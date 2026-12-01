/*
 * The lobby: one page the sync server answers `/` with, listing the scenes of the site and a link to join each
 * one in a shared event on this server. The server holds no scenes: the site (SITE_URL) does, so the list comes
 * from the site's `scenes/index.json`, or from SCENES. Nothing here touches a room; server/index.js hands in what
 * it knows. No dependencies, and no script on the page.
 */

/** A scene's folder name, and so also an event's name (server/index.js has the same rule for `/ws/<event>`). */
const NAME = /^[a-z0-9][a-z0-9-_]{0,63}$/i;
/** The room name a visitor may type: short enough to leave space for the scene's name in the event's. */
const ROOM = /^[a-z0-9][a-z0-9-_]{0,23}$/i;

export const isName = s => typeof s === 'string' && NAME.test(s);
export const isRoom = s => typeof s === 'string' && ROOM.test(s);

/** The site's address as a base for relative paths (it ends with `/`), or null when it is no http(s) address. */
export function siteBase(site) {
  let u;
  try { u = new URL(site); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.search = ''; u.hash = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.href;
}

/**
 * The event a scene is joined in. An event belongs to the scene of its first visitor, so the scene's name is part
 * of it: the room "team" is `team-loft` in the loft and `team-cinema` in the cinema, and the two never collide.
 * With no room it is the scene's own name, the event everyone lands in.
 */
export function eventFor(scene, room = '') {
  return (room ? `${room}-${scene}` : scene).slice(0, 64);
}

/** The address that opens `scene` on the site, joined to `event` on the sync server at `sync` (`ws://…` or `wss://…`). */
export function joinLink({ site, sync, scene, event }) {
  const u = new URL(site);
  u.searchParams.set('scene', scene);
  u.searchParams.set('event', event);
  if (sync) u.searchParams.set('sync', sync);
  return u.href;
}

/**
 * This server's WebSocket address as the visitor's browser reaches it, from the request for the page: the host it
 * asked for, and `wss` when it came over TLS (directly, or through a proxy that says so). Null for a host that is
 * no host name.
 */
export function syncUrlOf(req) {
  const host = req.headers.host ?? '';
  if (!/^[a-z0-9.\-[\]:]{1,255}$/i.test(host)) return null;
  const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  const tls = forwarded ? forwarded === 'https' : !!req.socket?.encrypted;
  return `${tls ? 'wss' : 'ws'}://${host}`;
}

/**
 * The scenes to list, as `list()` → `{ scenes: [{ name, title }], error }`. With `scenes` (names) given, those;
 * otherwise the site's `scenes/index.json`, read at most once per `ttlMs`. Each scene's title is read from its
 * `scene.json`; a scene whose file cannot be read is listed by its name. When the site cannot be reached the last
 * list that could be read is kept and `error` says what went wrong; it is tried again after `retryMs`.
 */
export function createSceneList({ site, scenes = null, fetch = globalThis.fetch, ttlMs = 60000, retryMs = 5000, timeoutMs = 3000, now = Date.now }) {
  let cached = { scenes: [], error: null }, until = -Infinity, pending = null;

  async function json(path) {
    const res = await fetch(new URL(path, site), { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  }

  async function read() {
    let names = scenes;
    if (!names) {
      const index = await json('scenes/index.json');
      if (!Array.isArray(index?.scenes)) throw new Error('scenes/index.json lists no scenes');
      names = index.scenes;
    }
    names = [...new Set(names.filter(isName))];
    return Promise.all(names.map(async name => {
      let title = name;
      try { const t = (await json(`scenes/${name}/scene.json`))?.title; if (typeof t === 'string' && t.trim()) title = t.trim().slice(0, 80); } catch { /* the name will do */ }
      return { name, title };
    }));
  }

  return {
    list() {
      if (now() < until) return Promise.resolve(cached);
      pending ??= read().then(
        list => { cached = { scenes: list, error: null }; until = now() + ttlMs; },
        e => { cached = { scenes: cached.scenes, error: e.message }; until = now() + retryMs; },
      ).then(() => { pending = null; return cached; });
      return pending;
    },
  };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STYLE = `
:root { color-scheme: dark; --bg: #07090c; --card: #0e1318; --line: #1f2a33; --text: #d7e2ea; --dim: #7f8f9c; --accent: #3df59b; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
main { max-width: 60rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
h1 { margin: 0 0 .25rem; font-size: 1.6rem; color: var(--accent); }
h2 { margin: 2.5rem 0 .75rem; font-size: 1rem; color: var(--dim); font-weight: normal; text-transform: uppercase; letter-spacing: .08em; }
p { margin: .25rem 0; color: var(--dim); }
a { color: var(--accent); }
form { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin-top: 1.5rem; }
input, button { font: inherit; color: var(--text); background: var(--card); border: 1px solid var(--line); padding: .5rem .75rem; }
input { min-width: 14rem; }
button { cursor: pointer; }
input:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: .75rem; }
li a { display: block; height: 100%; padding: 1rem; background: var(--card); border: 1px solid var(--line); text-decoration: none; }
li a:hover { border-color: var(--accent); }
li strong { display: block; color: var(--text); font-size: 1.1rem; }
li span { display: block; color: var(--dim); font-size: .85rem; overflow-wrap: anywhere; }
li em { font-style: normal; color: var(--accent); }
.note { margin-top: 1rem; padding: .75rem 1rem; border: 1px solid var(--line); border-left: 3px solid #f5b83d; color: var(--text); }
`;

/**
 * The page. `site` and `sync` as for `joinLink`; `scenes` and `error` from `createSceneList`; `room` the room name
 * asked for ('' for none) and `badRoom` a name that was asked for and refused; `live` the events open right now,
 * `[{ event, scene, online }]`, or null for a reader who may not know them (an event's name is all it takes to join it).
 */
export function lobbyPage({ site, sync, scenes, error = null, room = '', badRoom = null, live = null }) {
  const card = (scene, title, event, extra = '') =>
    `<li><a href="${esc(joinLink({ site, sync, scene, event }))}"><strong>${esc(title)}</strong><span>scene ${esc(scene)} · event ${esc(event)}</span>${extra}</a></li>`;
  const titles = new Map(scenes.map(s => [s.name, s.title]));
  const list = scenes.length
    ? `<ul>${scenes.map(s => card(s.name, s.title, eventFor(s.name, room))).join('')}</ul>`
    : '<p>No scenes to show.</p>';
  const open = live && live.length
    ? `<h2>Open now</h2><ul>${live.map(e => card(e.scene, titles.get(e.scene) ?? e.scene, e.event, `<span><em>${esc(e.online)} online</em></span>`)).join('')}</ul>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Join a scene</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Join a scene</h1>
<p>${room ? `Room <strong>${esc(room)}</strong>: send a link below to the people you want to meet there.` : 'Everyone who opens the same link meets in the same room.'}</p>
<form method="get" action="/">
<label for="room">Room name</label>
<input id="room" name="room" value="${esc(room)}" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]*" placeholder="a room of your own" autocomplete="off">
<button type="submit">Make links</button>
${room ? '<a href="/">without a room name</a>' : ''}
</form>
${badRoom != null ? `<p class="note">“${esc(badRoom)}” cannot be a room name: use up to 24 letters, digits, “-” and “_”, starting with a letter or a digit.</p>` : ''}
${error ? `<p class="note">The list of scenes could not be read from ${esc(site)}: ${esc(error)}</p>` : ''}
<h2>${room ? `Scenes, in room ${esc(room)}` : 'Scenes'}</h2>
${list}
${open}
</main>
</body>
</html>
`;
}

/** The headers the page goes out with: it runs no script, loads nothing and is never cached. */
export const LOBBY_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
});
