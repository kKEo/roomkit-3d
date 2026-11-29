#!/usr/bin/env node
/**
 * A spike, not a feature: two visitors in one event, each with a Rapier world of its own, and one crate.
 * The first walks into the crate and pushes it; the second watches its copy follow, then walks up and pushes it back.
 *
 *   node tools/loadtest/push.js [--url ws://localhost:8787] [--event push] [--hz 8] [--delay 120]
 *
 * Nothing new travels over the wire. The crate is one shared key (`item:crate` → [x, y, z, yaw]); whoever pushes
 * holds the key's lease (`grab`) and writes it `--hz` times a second while the crate moves; everyone else shows
 * what arrives, `--delay` ms behind, sliding between the last two values. It reports what that costs and how far
 * the watcher's copy is from the pusher's. Needs the sync server (`PORT=8787 node server/index.js`).
 */
import { packPose, PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { loadEngine, walkSettings } from '../../src/physics/engine.js';

const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : process.argv[i + 1]; };
const URL_ = arg('url', 'ws://localhost:8787');
const EVENT = arg('event', `push${Date.now() % 100000}`);
const HZ = +arg('hz', 8);
const DELAY = +arg('delay', 120);
const KEY = 'item:crate';
const FRAME = 1000 / 60;
const round = (v, n = 1000) => Math.round(v * n) / n;

const engine = await loadEngine('rapier');
const room = [[-7, -9], [7, -9], [7, 9], [-7, 9]];

function visitor(name, at) {
  const world = engine.createWorld({ footprint: room, height: 3.2, solids: [] });
  const body = world.createBody({ position: at, settings: walkSettings() });
  const crate = world.createItem({ key: KEY, size: [0.8, 0.8, 0.8], position: { x: 0, y: 0, z: 2 }, mass: 20, owned: false });
  const v = {
    name, world, body, crate, id: null, owner: null, mine: false, input: { x: 0, z: 0 },
    out: { item: 0, itemBytes: 0, pose: 0, poseBytes: 0, other: 0 }, in: { state: 0, stateBytes: 0, lease: 0, leaseBytes: 0, rejects: 0 },
    samples: [], lastSent: null, lastSentAt: 0, lastPoseAt: 0, touchedAt: null, grantedAt: null, grants: [], sentAt: new Map(), echo: [],
  };
  const ws = new WebSocket(`${URL_}/ws/${EVENT}`);
  ws.binaryType = 'arraybuffer';
  const send = (d, kind) => {
    if (ws.readyState !== 1) return;
    ws.send(d);
    const bytes = typeof d === 'string' ? d.length : d.byteLength;
    if (kind === 'item') { v.out.item++; v.out.itemBytes += bytes; } else if (kind === 'pose') { v.out.pose++; v.out.poseBytes += bytes; } else v.out.other++;
  };
  v.ready = new Promise((resolve, reject) => {
    ws.onerror = () => reject(new Error(`cannot reach ${URL_}: start the sync server with PORT=8787 node server/index.js`));
    ws.onopen = () => send(JSON.stringify({ t: 'join', v: PROTOCOL_VERSION, scene: 'walkabout', name, color: '#3388cc' }));
    ws.onmessage = ev => {
      if (typeof ev.data !== 'string') return;
      const m = JSON.parse(ev.data);
      if (m.t === 'welcome') {
        v.id = m.id;
        send(JSON.stringify({ t: 'intent', intent: { kind: 'free', from: { position: [at.x, 1.6, at.z], target: [0, 1, 2] } } }));
        resolve();
      } else if (m.t === 'state' && m.key === KEY) {
        v.in.state++; v.in.stateBytes += ev.data.length;
        if (m.by === v.id) { const t = v.sentAt.get(m.value.join()); if (t != null) v.echo.push(performance.now() - t); }
        else v.samples.push({ at: performance.now(), value: m.value });
      } else if (m.t === 'lease' && m.key === KEY) {
        v.in.lease++; v.in.leaseBytes += ev.data.length;
        v.owner = m.owner;
        if (m.owner === v.id && v.touchedAt != null) { v.grants.push(performance.now() - v.touchedAt); v.touchedAt = null; }
        if (m.owner != null && m.owner !== v.id && v.mine) { v.mine = false; world.own(crate, false); } // someone else got it first
      } else if (m.t === 'reject' && m.key === KEY) {
        v.in.rejects++;
        if (m.reason === 'leased' && v.mine) { v.mine = false; world.own(crate, false); }
      }
    };
  });

  /** One frame of `seconds`. */
  v.frame = (seconds, now) => {
    world.step(body, v.input, seconds);
    // touching a crate nobody holds: take it over at once, and ask for the lease
    if (body.touched === crate && !v.mine && v.owner == null) {
      v.mine = true; world.own(crate, true);
      v.touchedAt = now;
      send(JSON.stringify({ t: 'grab', key: KEY }), 'other');
    }
    if (!v.mine) { // follow what the owner says, a little behind, sliding between the two values around that moment
      const at = now - DELAY, s = v.samples;
      while (s.length > 2 && s[1].at <= at) s.shift();
      if (s.length) {
        const a = s[0], b = s[1] ?? a, k = b === a ? 1 : Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at)));
        const mix = i => a.value[i] + (b.value[i] - a.value[i]) * k, yaw = mix(3);
        world.moveItem(crate, { position: { x: mix(0), y: mix(1), z: mix(2) }, rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } });
      }
    }
    world.advance(seconds);
    if (v.mine) {
      const r = crate.rotation, value = [round(crate.position.x), round(crate.position.y), round(crate.position.z), round(2 * Math.atan2(r.y, r.w))];
      const text = value.join();
      if (text !== v.lastSent && now - v.lastSentAt >= 1000 / HZ - 2) {
        v.sentAt.set(text, now);
        send(JSON.stringify({ t: 'op', key: KEY, value }), 'item');
        v.lastSent = text; v.lastSentAt = now;
      } else if (text === v.lastSent && !crate.moving && now - v.lastSentAt > 300) { // it has come to rest and everyone has its place: let it go
        v.mine = false; world.own(crate, false);
        v.samples.length = 0; v.samples.push({ at: now, value });
        send(JSON.stringify({ t: 'drop', key: KEY }), 'other');
      }
    }
    const moving = Math.hypot(body.velocity.x, body.velocity.z) > 0.05;
    if (moving && now - v.lastPoseAt >= 1000 / 15) {
      send(packPose({ position: [body.view.x, body.view.y + 1.6, body.view.z], yaw: Math.atan2(v.input.x, v.input.z), pitch: 0 }), 'pose');
      v.lastPoseAt = now;
    }
  };
  v.close = () => ws.close();
  return v;
}

const a = visitor('pusher', { x: 0, y: 0, z: 0 }), b = visitor('watcher', { x: 3, y: 0, z: 6 });
await Promise.all([a.ready, b.ready]);
console.log(`two visitors → ${URL_}/ws/${EVENT}; the crate is written ${HZ} times a second, shown ${DELAY} ms behind`);

// what each does, by the second
const towards = (v, x, z) => { const dx = x - v.body.position.x, dz = z - v.body.position.z, d = Math.hypot(dx, dz); return d < 0.1 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d }; };
const script = [
  { until: 1, text: 'both stand' },
  { until: 2.6, text: 'the pusher walks north into the crate', a: () => ({ x: 0, z: 1 }) },
  { until: 4.5, text: 'the pusher stops; the crate comes to rest' },
  { until: 6, text: 'the watcher walks to the crate\'s east side', b: () => towards(b, b.crate.position.x + 1.3, b.crate.position.z) },
  { until: 8, text: 'the watcher pushes it west', b: () => ({ x: -1, z: 0 }) },
  { until: 10, text: 'both stand' },
];
const phases = script.map(s => ({ ...s, err: [], max: 0, bytes: 0, ops: 0 }));
const dist = () => Math.hypot(a.crate.position.x - b.crate.position.x, a.crate.position.y - b.crate.position.y, a.crate.position.z - b.crate.position.z);
const start = performance.now();
let last = start, wasA = 0, wasB = 0;
await new Promise(resolve => {
  const timer = setInterval(() => {
    const now = performance.now(), t = (now - start) / 1000, seconds = (now - last) / 1000;
    last = now;
    const phase = phases.find(p => t < p.until);
    if (!phase) { clearInterval(timer); resolve(); return; }
    a.input = phase.a?.() ?? { x: 0, z: 0 }; b.input = phase.b?.() ?? { x: 0, z: 0 };
    a.frame(seconds, now); b.frame(seconds, now);
    const d = dist();
    phase.err.push(d); phase.max = Math.max(phase.max, d);
    phase.bytes += a.out.itemBytes + b.out.itemBytes - wasA; wasA = a.out.itemBytes + b.out.itemBytes;
    phase.ops += a.out.item + b.out.item - wasB; wasB = a.out.item + b.out.item;
  }, FRAME);
});

const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
console.log('\nwhat happened');
let from = 0;
for (const p of phases) {
  console.log(`  ${String(from).padStart(4)}–${String(p.until).padEnd(4)} s  ${p.text.padEnd(42)} copies apart: mean ${(mean(p.err) * 100).toFixed(1)} cm, most ${(p.max * 100).toFixed(1)} cm; ${p.ops} writes, ${p.bytes} B`);
  from = p.until;
}
const place = v => `[${round(v.crate.position.x)}, ${round(v.crate.position.z)}]`;
console.log(`\n  the crate ends at ${place(a)} for the pusher and ${place(b)} for the watcher: ${(dist() * 1000).toFixed(1)} mm apart`);
const ops = a.out.item + b.out.item, up = (a.out.itemBytes + b.out.itemBytes) / ops, down = (a.in.stateBytes + b.in.stateBytes) / (a.in.state + b.in.state);
console.log('\ntraffic for the crate');
console.log(`  ${ops} writes, ${up.toFixed(0)} B each up, ${down.toFixed(0)} B each down to every visitor`);
console.log(`  while it is pushed (${HZ} writes a second): ${(HZ * up / 1024).toFixed(2)} kB/s up from the pusher, ${(HZ * down / 1024).toFixed(2)} kB/s down to each visitor; at rest: nothing`);
console.log(`  for comparison, a walking visitor's own pose: ${(15 * 11 / 1024).toFixed(2)} kB/s up; the same crate as a binary entry (10 B at ${HZ} Hz): ${(HZ * 10 / 1024).toFixed(2)} kB/s`);
console.log(`  leases: ${a.in.lease} announcements, ${(a.in.leaseBytes / Math.max(1, a.in.lease)).toFixed(0)} B each; touch → lease granted: ${[...a.grants, ...b.grants].map(x => x.toFixed(1) + ' ms').join(', ') || 'never'}`);
const echo = [...a.echo, ...b.echo].sort((x, y) => x - y);
console.log(`  write → echo: p50 ${echo[Math.floor(echo.length / 2)]?.toFixed(1)} ms, most ${echo.at(-1)?.toFixed(1)} ms; refused writes: ${a.in.rejects + b.in.rejects}`);
a.close(); b.close();
process.exit(0);
