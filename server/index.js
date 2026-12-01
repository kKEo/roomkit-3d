import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { createRoom } from './room.js';
import { sendGuarded } from './send.js';
import { siteBase, isRoom, syncUrlOf, createSceneList, lobbyPage, LOBBY_HEADERS } from './lobby.js';

/**
 * The sync server: one process, one room per event, over `ws`. Clients connect to
 * `ws://host:PORT/ws/<event>` and send a `join` naming the scene; the first join of an event decides
 * which scene it is for. See docs/guide/operator/deploy/sync-server.md for running it.
 *
 * Environment:
 *   PORT        listen port (default 8787)
 *   HOST        bind address (default 0.0.0.0)
 *   ORIGINS     comma-separated page origins allowed to connect (default: any)
 *   TICK_HZ     pose broadcast rate (default 10)
 *   MAX_CLIENTS per event (default 200)
 *   MAX_BUFFERED_KB how much a client may be behind before it is dropped (default 1024; a quarter of it already stops its pose frames)
 *   STATE_DIR   directory for per-event state snapshots (default: none, state lives in memory only)
 *   PERSIST_MS  how often changed state is written to STATE_DIR, and a failed write tried again (default 10000)
 *   STATUS_TOKEN bearer token for /status (default: none, and /status answers only requests from this machine)
 *   EMPTY_TTL_MS how long an event nobody is in stays open, with its state (default 60000)
 *   SITE_URL    address of the viewer, such as https://example.github.io/roomkit/; with it `/` is the lobby, a page of
 *               links for joining each scene (default: none, and `/` is 404)
 *   SCENES      comma-separated scene names for the lobby (default: the site's scenes/index.json)
 *   SYNC_URL    this server's address as browsers reach it, such as wss://sync.example.com, for the lobby's links
 *               (default: taken from the request for the page)
 *   LOG         "debug" for per-client messages
 */
const env = (k, d) => (process.env[k] == null || process.env[k] === '' ? d : process.env[k]);
const PORT = +env('PORT', 8787);
const HOST = env('HOST', '0.0.0.0');
const ORIGINS = env('ORIGINS', '').split(',').map(s => s.trim()).filter(Boolean);
const TICK_MS = Math.round(1000 / Math.max(1, +env('TICK_HZ', 10)));
const MAX_CLIENTS = +env('MAX_CLIENTS', 200);
const STATE_DIR = env('STATE_DIR', '');
const MAX_BUFFERED = +env('MAX_BUFFERED_KB', 1024) * 1024; // see server/send.js
const DEBUG = env('LOG', '') === 'debug';
const EVENT_NAME = /^[a-z0-9][a-z0-9-_]{0,63}$/i;
const MAX_MESSAGE = 16 * 1024;
const EMPTY_TTL = +env('EMPTY_TTL_MS', 60000); // an empty event (nobody left to resume) is dropped after this
const PERSIST_MS = Math.max(100, +env('PERSIST_MS', 10000));
const STATUS_TOKEN = env('STATUS_TOKEN', '');
const SITE = env('SITE_URL', '') ? siteBase(env('SITE_URL', '')) : '';
const SCENES = env('SCENES', '').split(',').map(s => s.trim()).filter(Boolean);
const SYNC_URL = env('SYNC_URL', '');

const log = (...a) => console.log(new Date().toISOString(), ...a);
const debug = DEBUG ? log : () => {};

const rooms = new Map(); // event → { room, timer }

function snapshotPath(event) { return path.join(STATE_DIR, `${event}.json`); }

/** Closes an event that has nobody in it after EMPTY_TTL, unless someone joins before. */
function armClose(event) {
  const e = rooms.get(event);
  if (!e) return;
  if (e.timer) clearTimeout(e.timer);
  e.timer = setTimeout(() => {
    e.timer = null;
    if (e.room.size) return; // someone came back in the meantime
    persist(event, e.room); e.room.close(); rooms.delete(event); log(`event ${event}: closed (empty)`);
  }, EMPTY_TTL);
}

function roomFor(event, scene) {
  let r = rooms.get(event);
  if (r) { if (r.timer) { clearTimeout(r.timer); r.timer = null; } return r.room; }
  const room = createRoom({
    scene, tickMs: TICK_MS, maxClients: MAX_CLIENTS, log: (...a) => debug(`[${event}]`, ...a),
    onEmpty: () => armClose(event),
  });
  if (STATE_DIR) {
    try { room.restore(JSON.parse(fs.readFileSync(snapshotPath(event), 'utf8'))); log(`event ${event}: state restored`); } catch { /* none yet */ }
  }
  rooms.set(event, { room, timer: null });
  log(`event ${event}: opened for scene ${scene}`);
  return room;
}

function persist(event, room) {
  if (!STATE_DIR || !room.takeDirty()) return;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const file = snapshotPath(event);
    fs.writeFileSync(file + '.tmp', JSON.stringify(room.snapshot()));
    fs.renameSync(file + '.tmp', file);
  } catch (e) {
    // still owed: the next round tries again, so a full or read-only volume that is fixed loses nothing
    room.markDirty();
    log(`event ${event}: could not persist state: ${e.message}`);
  }
}
if (STATE_DIR) setInterval(() => { for (const [event, { room }] of rooms) persist(event, room); }, PERSIST_MS).unref();

/**
 * Who may read /status: it names every live event, and an event's name is all it takes to join it and write its
 * state. With STATUS_TOKEN set, a request bearing it; without, only a request from this machine (a reverse proxy
 * in front, such as the Caddy of compose.yml, connects from another address, so the outside world gets 404).
 */
function mayReadStatus(req) {
  if (STATUS_TOKEN) return req.headers.authorization === `Bearer ${STATUS_TOKEN}`;
  const a = req.socket.remoteAddress ?? '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

const sceneList = SITE ? createSceneList({ site: SITE, scenes: SCENES.length ? SCENES : null }) : null;

/** The lobby (server/lobby.js): the scenes of the site with a link to join each; the open events only for who may read /status. */
async function lobby(req, res, query) {
  const sync = SYNC_URL || syncUrlOf(req);
  if (!sync) { res.writeHead(400); res.end(); return; }
  const asked = (query.get('room') ?? '').trim();
  const room = isRoom(asked) ? asked : '';
  const { scenes, error } = await sceneList.list();
  const live = mayReadStatus(req) ? [...rooms].filter(([, { room: r }]) => r.size).map(([event, { room: r }]) => ({ event, scene: r.scene, online: r.size })) : null;
  const body = lobbyPage({ site: SITE, sync, scenes, error, room, badRoom: asked && !room ? asked.slice(0, 40) : null, live });
  res.writeHead(200, LOBBY_HEADERS);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer((req, res) => {
  if (sceneList && (req.method === 'GET' || req.method === 'HEAD')) {
    let url = null;
    try { url = new URL(req.url, 'http://localhost'); } catch { /* not an address: 404 below */ }
    if (url?.pathname === '/') {
      lobby(req, res, url.searchParams).catch(e => { log(`lobby: ${e.message}`); if (!res.headersSent) res.writeHead(500); res.end(); });
      return;
    }
  }
  if (req.url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (req.url === '/status' && mayReadStatus(req)) {
    const body = Object.fromEntries([...rooms].map(([event, { room }]) => [event, { scene: room.scene, ...room.stats }]));
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); return;
  }
  res.writeHead(404); res.end();
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_MESSAGE,
  perMessageDeflate: false, // frames are tiny; compression would cost more CPU than bytes
});

server.on('upgrade', (req, socket, head) => {
  const m = /^\/ws\/([^/?#]+)/.exec(req.url || '');
  const origin = req.headers.origin;
  // a malformed escape (/ws/%E0%A4%A) makes decodeURIComponent throw: that is a bad name, not a reason to die
  let event = '';
  try { event = decodeURIComponent(m?.[1] ?? ''); } catch { /* not a name */ }
  if (!EVENT_NAME.test(event)) { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); socket.destroy(); return; }
  if (ORIGINS.length && !ORIGINS.includes(origin)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req, event));
});

wss.on('connection', (ws, req, event) => {
  ws.binaryType = 'arraybuffer';
  let client = null, room = null;
  const conn = {
    send: data => { if (sendGuarded(ws, data, MAX_BUFFERED) === 'terminated') log(`[${event}] dropped a client that stopped reading`); },
    close: (code, reason) => ws.close(code, reason),
  };
  // the first frame is the join (text); anything else is refused
  const joinTimer = setTimeout(() => { if (!client) ws.close(4002, 'no join'); }, 5000);
  ws.on('pong', () => { if (client && room) room.touch(client); });
  ws.on('message', (data, isBinary) => {
    if (!client) {
      clearTimeout(joinTimer);
      if (isBinary) { ws.close(4000, 'invalid'); return; }
      const text = data.toString();
      let scene;
      try { scene = JSON.parse(text)?.scene; } catch { /* the room reports it */ }
      // an event that is still open is joined through roomFor too: that is what calls off its closing when it was empty
      const existed = rooms.has(event);
      room = existed || (typeof scene === 'string' && scene) ? roomFor(event, scene) : null;
      if (!room) { ws.send(JSON.stringify({ t: 'error', code: 'invalid', message: 'the join must name a scene' })); ws.close(4000, 'invalid'); return; }
      client = room.join(conn, text);
      if (client) debug(`[${event}] join ${client.id} ${client.name} from ${req.socket.remoteAddress} (${room.size} online)`);
      else if (!existed) {
        // a refused join (wrong version, bad name) must not leave an empty room that pins the event to its scene
        room.close(); rooms.delete(event); debug(`[${event}] dropped: the first join was refused`);
      } else if (!room.size) armClose(event); // the attempt called off the closing of an empty event: call it on again
      return;
    }
    if (client.conn !== conn) return; // this connection was replaced by a newer one of the same visitor
    room.message(client, isBinary ? data : data.toString());
  });
  ws.on('close', () => { clearTimeout(joinTimer); if (client && room && client.conn === conn) { room.leave(client, conn); debug(`[${event}] left ${client.id} (${room.size} online)`); } });
  ws.on('error', e => debug(`[${event}] socket error: ${e.message}`));
});

// Transport-level liveness: a pong counts as "still here" for the room too, so a page whose timers the
// browser throttles (a background tab) keeps its place; a dead peer is noticed within half a minute.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);
wss.on('connection', ws => { ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; }); });

function shutdown(signal) {
  log(`${signal}: shutting down`);
  clearInterval(heartbeat);
  for (const [event, { room, timer }] of rooms) { if (timer) clearTimeout(timer); persist(event, room); room.close(); }
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

if (SITE === null) log(`SITE_URL is not an http(s) address: the lobby is off`);
server.listen(PORT, HOST, () => log(`sync server listening on ${HOST}:${PORT} (tick ${TICK_MS} ms, max ${MAX_CLIENTS} clients/event${ORIGINS.length ? `, origins ${ORIGINS.join(' ')}` : ''}${STATE_DIR ? `, state in ${STATE_DIR}` : ''}${SITE ? `, lobby for ${SITE}` : ''})`));
