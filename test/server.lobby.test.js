import { describe, it, expect, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION } from '../src/net/protocol.js';
import { siteBase, eventFor, joinLink, syncUrlOf, isRoom, createSceneList, lobbyPage } from '../server/lobby.js';

describe('the lobby: links', () => {
  it('takes the site as a base that ends with a slash, and refuses what is no web address', () => {
    expect(siteBase('https://example.github.io/roomkit')).toBe('https://example.github.io/roomkit/');
    expect(siteBase('http://localhost:5173/?x=1#y')).toBe('http://localhost:5173/');
    expect(siteBase('javascript:alert(1)')).toBe(null);
    expect(siteBase('not an address')).toBe(null);
  });

  it('names the event after the scene, and after the room and the scene for a room of one\'s own', () => {
    expect(eventFor('loft')).toBe('loft');
    expect(eventFor('loft', 'team')).toBe('team-loft');
    // the same room in two scenes is two events: an event belongs to one scene
    expect(eventFor('cinema', 'team')).not.toBe(eventFor('loft', 'team'));
    expect(eventFor('s'.repeat(64), 'r'.repeat(24))).toHaveLength(64);
  });

  it('builds the address the viewer reads: scene, event and this server', () => {
    const u = new URL(joinLink({ site: 'https://example.github.io/roomkit/', sync: 'wss://sync.example.com', scene: 'loft', event: 'team-loft' }));
    expect(u.origin + u.pathname).toBe('https://example.github.io/roomkit/');
    expect(Object.fromEntries(u.searchParams)).toEqual({ scene: 'loft', event: 'team-loft', sync: 'wss://sync.example.com' });
  });

  it('takes this server\'s address from the request: the host asked for, wss behind TLS', () => {
    expect(syncUrlOf({ headers: { host: 'localhost:8787' }, socket: {} })).toBe('ws://localhost:8787');
    expect(syncUrlOf({ headers: { host: 'sync.example.com', 'x-forwarded-proto': 'https' }, socket: {} })).toBe('wss://sync.example.com');
    expect(syncUrlOf({ headers: { host: 'sync.example.com' }, socket: { encrypted: true } })).toBe('wss://sync.example.com');
    expect(syncUrlOf({ headers: { host: '[::1]:8787' }, socket: {} })).toBe('ws://[::1]:8787');
    expect(syncUrlOf({ headers: { host: 'evil.example/"><script>' }, socket: {} })).toBe(null);
    expect(syncUrlOf({ headers: {}, socket: {} })).toBe(null);
  });

  it('accepts a short room name of letters, digits, - and _', () => {
    expect(isRoom('team-7')).toBe(true);
    expect(isRoom('')).toBe(false);
    expect(isRoom('-team')).toBe(false);
    expect(isRoom('a b')).toBe(false);
    expect(isRoom('x'.repeat(25))).toBe(false);
  });
});

/** A fake site: `files` maps a path to its JSON, or to an Error to fail with; counts the requests. */
function fakeSite(files) {
  const calls = [];
  const fetch = async url => {
    const p = new URL(url).pathname;
    calls.push(p);
    const f = files[p];
    if (f instanceof Error) throw f;
    return f === undefined ? { ok: false, status: 404 } : { ok: true, status: 200, json: async () => f };
  };
  return { fetch, calls };
}

describe('the lobby: the list of scenes', () => {
  const site = 'https://site.example/';
  const files = {
    '/scenes/index.json': { default: 'loft', scenes: ['loft', 'cinema', '../etc', 'loft', 7] },
    '/scenes/loft/scene.json': { title: 'Cyan Loft' },
  };

  it('reads the site\'s index and each scene\'s title, and drops what is no scene name', async () => {
    const { scenes, error } = await createSceneList({ site, ...fakeSite(files) }).list();
    expect(error).toBe(null);
    // the cinema's scene.json is missing: it is listed by its name
    expect(scenes).toEqual([{ name: 'loft', title: 'Cyan Loft' }, { name: 'cinema', title: 'cinema' }]);
  });

  it('asks the site again only when the list is old', async () => {
    let t = 0;
    const s = fakeSite(files), list = createSceneList({ site, fetch: s.fetch, ttlMs: 1000, now: () => t });
    await list.list(); await list.list();
    expect(s.calls.filter(p => p === '/scenes/index.json')).toHaveLength(1);
    t = 1001;
    await list.list();
    expect(s.calls.filter(p => p === '/scenes/index.json')).toHaveLength(2);
  });

  it('asks once for several readers at the same moment', async () => {
    const s = fakeSite(files), list = createSceneList({ site, fetch: s.fetch });
    await Promise.all([list.list(), list.list(), list.list()]);
    expect(s.calls.filter(p => p === '/scenes/index.json')).toHaveLength(1);
  });

  it('keeps the last list when the site cannot be reached, says why, and tries again soon', async () => {
    let t = 0;
    const live = { ...files }, s = fakeSite(live);
    const list = createSceneList({ site, fetch: s.fetch, ttlMs: 1000, retryMs: 100, now: () => t });
    await list.list();
    live['/scenes/index.json'] = new Error('connection refused');
    t = 2000;
    let r = await list.list();
    expect(r.error).toBe('connection refused');
    expect(r.scenes.map(x => x.name)).toEqual(['loft', 'cinema']);
    live['/scenes/index.json'] = files['/scenes/index.json'];
    t = 2050;
    expect((await list.list()).error).toBe('connection refused'); // not yet asked again
    t = 2101;
    r = await list.list();
    expect(r.error).toBe(null);
  });

  it('reports an index that lists no scenes, and a site that answers with an error', async () => {
    expect((await createSceneList({ site, ...fakeSite({ '/scenes/index.json': {} }) }).list()).error).toMatch(/lists no scenes/);
    expect((await createSceneList({ site, ...fakeSite({}) }).list()).error).toMatch(/HTTP 404/);
  });

  it('lists the given names without asking the site for its index', async () => {
    const s = fakeSite(files);
    const { scenes } = await createSceneList({ site, scenes: ['cinema', 'bad name'], fetch: s.fetch }).list();
    expect(scenes).toEqual([{ name: 'cinema', title: 'cinema' }]);
    expect(s.calls).not.toContain('/scenes/index.json');
  });
});

describe('the lobby: the page', () => {
  const base = { site: 'https://site.example/', sync: 'wss://sync.example', scenes: [{ name: 'loft', title: 'Cyan Loft' }, { name: 'cinema', title: 'Cinema' }] };
  const links = html => [...html.matchAll(/<li><a href="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&'));

  it('links every scene to its own event', () => {
    const html = lobbyPage(base);
    expect(links(html)).toEqual([
      'https://site.example/?scene=loft&event=loft&sync=wss%3A%2F%2Fsync.example',
      'https://site.example/?scene=cinema&event=cinema&sync=wss%3A%2F%2Fsync.example',
    ]);
    expect(html).toContain('Cyan Loft');
    expect(html).not.toContain('Open now');
  });

  it('links every scene to the room asked for', () => {
    const html = lobbyPage({ ...base, room: 'team' });
    expect(links(html).map(l => new URL(l).searchParams.get('event'))).toEqual(['team-loft', 'team-cinema']);
    expect(html).toContain('value="team"');
  });

  it('shows the open events only when it is handed them', () => {
    const html = lobbyPage({ ...base, live: [{ event: 'secret-loft', scene: 'loft', online: 3 }] });
    expect(html).toContain('Open now');
    expect(html).toContain('3 online');
    expect(links(html).at(-1)).toContain('event=secret-loft');
    expect(lobbyPage({ ...base, live: [] })).not.toContain('Open now');
  });

  it('escapes whatever it is given', () => {
    const html = lobbyPage({ ...base, scenes: [{ name: 'loft', title: '<img src=x onerror=1>' }], error: '<script>1</script>', badRoom: '"><script>' });
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
  });

  it('says so when there is nothing to list', () => {
    expect(lobbyPage({ ...base, scenes: [], error: 'connection refused' })).toMatch(/connection refused[\s\S]*No scenes to show/);
  });
});

/** The real server process next to a small site, for what only the entry file does: the route, the headers, who sees the open events. */
describe('the lobby: the sync server process', () => {
  const freePort = () => new Promise(res => { const s = net.createServer().listen(0, () => { const { port: p } = s.address(); s.close(() => res(p)); }); });
  const stop = [];
  afterAll(() => { for (const f of stop) f(); });

  async function startServer(env) {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SITE_URL: '', SCENES: '', SYNC_URL: '', STATUS_TOKEN: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    stop.push(() => child.kill());
    await new Promise((res, rej) => {
      child.stdout.on('data', d => { if (String(d).includes('listening')) res(); });
      child.on('exit', code => rej(new Error(`server exited early (${code})`)));
      setTimeout(() => rej(new Error('server did not start')), 8000);
    });
    return `127.0.0.1:${port}`;
  }

  async function startSite() {
    const site = http.createServer((req, res) => {
      const files = { '/roomkit/scenes/index.json': { scenes: ['loft', 'cinema'] }, '/roomkit/scenes/loft/scene.json': { title: 'Cyan Loft' } };
      const f = files[req.url];
      res.writeHead(f ? 200 : 404, { 'Content-Type': 'application/json' }); res.end(f ? JSON.stringify(f) : '');
    });
    await new Promise(r => site.listen(0, '127.0.0.1', r));
    stop.push(() => site.close());
    return `http://127.0.0.1:${site.address().port}/roomkit`;
  }

  it('answers / with 404 when no site is named, as before', async () => {
    const base = await startServer({});
    expect((await fetch(`http://${base}/`)).status).toBe(404);
  });

  it('serves the page of links, without script, and the open events to this machine only by default', async () => {
    const site = await startSite(), base = await startServer({ SITE_URL: site });
    const res = await fetch(`http://${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(res.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
    const html = await res.text();
    expect(html).toContain('Cyan Loft');
    expect(html).toContain(`${site}/?scene=loft&amp;event=loft&amp;sync=${encodeURIComponent(`ws://${base}`)}`);
    expect(html).not.toContain('Open now');

    // a room of one's own, and a name that cannot be one
    expect(await (await fetch(`http://${base}/?room=team`)).text()).toContain('event=team-cinema');
    const bad = await (await fetch(`http://${base}/?room=${encodeURIComponent('a b<')}`)).text();
    expect(bad).toContain('cannot be a room name');
    expect(bad).toContain('event=loft');

    // someone joins: this machine sees the event listed
    const ws = new WebSocket(`ws://${base}/ws/hidden-loft`);
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    ws.send(JSON.stringify({ t: 'join', v: PROTOCOL_VERSION, scene: 'loft', name: 'Ada', color: '#00ff66' }));
    await new Promise(r => ws.once('message', r));
    const open = await (await fetch(`http://${base}/`)).text();
    expect(open).toContain('Open now');
    expect(open).toContain('event=hidden-loft');
    expect(open).toContain('1 online');
    ws.close();

    // other paths and methods are not the page
    expect((await fetch(`http://${base}/index.html`)).status).toBe(404);
    expect((await fetch(`http://${base}/`, { method: 'POST' })).status).toBe(404);
    const head = await fetch(`http://${base}/`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  it('keeps the open events from a reader without the token, uses SCENES and SYNC_URL when given', async () => {
    const site = await startSite(), base = await startServer({ SITE_URL: site, STATUS_TOKEN: 's3cret', SCENES: 'cinema', SYNC_URL: 'wss://sync.example.com' });
    const ws = new WebSocket(`ws://${base}/ws/hidden-cinema`);
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    ws.send(JSON.stringify({ t: 'join', v: PROTOCOL_VERSION, scene: 'cinema', name: 'Ada', color: '#00ff66' }));
    await new Promise(r => ws.once('message', r));
    const html = await (await fetch(`http://${base}/`)).text();
    expect(html).not.toContain('hidden-cinema');
    expect(html).not.toContain('Cyan Loft');
    expect(html).toContain(`sync=${encodeURIComponent('wss://sync.example.com')}`);
    const mine = await (await fetch(`http://${base}/`, { headers: { Authorization: 'Bearer s3cret' } })).text();
    expect(mine).toContain('event=hidden-cinema');
    ws.close();
  });

  it('still serves the page, with the reason, when the site is down', async () => {
    const port = await freePort(), base = await startServer({ SITE_URL: `http://127.0.0.1:${port}/` });
    const res = await fetch(`http://${base}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/could not be read[\s\S]*No scenes to show/);
  });

  it('turns the lobby off for a site that is no web address', async () => {
    const base = await startServer({ SITE_URL: 'ftp://example.com/' });
    expect((await fetch(`http://${base}/`)).status).toBe(404);
  });
});
