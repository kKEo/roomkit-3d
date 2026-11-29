import { containsPoint } from '../lib/footprint.js';
import { walkSettings } from './engine.js';

/**
 * The built-in physics engine (see ./engine.js for the contract): a walker moved by rules, not forces. The body is
 * an upright cylinder standing on its feet; the world is the room's outline, a flat floor and upright prisms.
 * Pure maths, no three.js, so it runs in Node.
 *
 * One step: ease the speed over the floor towards what is wished, apply a jump or gravity, move sideways and push
 * the body out of what it overlaps, then put it on the highest surface under its feet or let it fall. A solid
 * blocks when it overlaps the body above the step height, is stood on when its top is within the step height,
 * and is passed under when it starts above the head.
 */

/** The length of one step, seconds. A frame is cut into steps of this length, so a slow frame cannot pass a wall. */
export const STEP = 1 / 120;
const MAX_FRAME = 0.25; // a longer frame (a tab that slept) is not caught up
const PASSES = 4;
const EPS = 1e-9;
// in proportion to the body's radius
const SUPPORT = 0.5; // how far the feet's centre may be off a top and still rest on it
// how fast the speed over the floor follows what is wished, per second
const GRIP = 12, AIR_GRIP = 3;
const AIR_STEP = 0.05; // in the air only an edge this low (m) is stepped onto: a jump has to clear the rest

/** Push a circle (p.x, p.z, r) out of a convex outline, in place; true when it had to move. */
function pushOutOf(p, poly, r) {
  let inside = true, sign = 0, best = Infinity, qx = 0, qz = 0, nx = 0, nz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz || 1e-12;
    const cross = dx * (p.z - a[1]) - dz * (p.x - a[0]);
    if (Math.abs(cross) > 1e-12) { if (!sign) sign = Math.sign(cross); else if (Math.sign(cross) !== sign) inside = false; }
    const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / len2));
    const x = a[0] + dx * t, z = a[1] + dz * t, d = Math.hypot(p.x - x, p.z - z);
    if (d < best) { best = d; qx = x; qz = z; const l = Math.sqrt(len2); nx = dz / l; nz = -dx / l; }
  }
  if (inside) { // out through the nearest edge
    let ox = qx - p.x, oz = qz - p.z;
    if (best < EPS) { ox = nx; oz = nz; } else { ox /= best; oz /= best; }
    p.x = qx + ox * r; p.z = qz + oz * r;
    return true;
  }
  if (best >= r) return false;
  p.x = qx + ((p.x - qx) / (best || 1)) * r; p.z = qz + ((p.z - qz) / (best || 1)) * r;
  return true;
}

/** How far a point is from a convex outline; 0 inside it. */
function distanceTo(p, poly) {
  const q = { x: p.x, z: p.z };
  if (pushOutOf(q, poly, 0)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz || 1e-12)));
    best = Math.min(best, Math.hypot(p.x - a[0] - dx * t, p.z - a[1] - dz * t));
  }
  return best;
}

/** Keep a circle off the room's outline, in place; true when it had to move. */
function pushInside(p, footprint, r) {
  let moved = false;
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i], b = footprint[(i + 1) % footprint.length], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz || 1e-12)));
    const qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(p.x - qx, p.z - qz);
    if (d < r && d > EPS) { p.x = qx + ((p.x - qx) / d) * r; p.z = qz + ((p.z - qz) / d) * r; moved = true; }
  }
  return moved;
}

function createWorld({ footprint, height, solids = [], isMet = () => true }) {
  // each solid with the box around its outline, so most are passed over with four comparisons
  const all = solids.map(solid => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of solid.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { solid, poly: solid.poly, y0: solid.y0, y1: solid.y1, x0, x1, z0, z1 };
  });
  const there = s => !s.solid.while || isMet(s.solid.while);
  const near = (s, p, m) => p.x > s.x0 - m && p.x < s.x1 + m && p.z > s.z0 - m && p.z < s.z1 + m;

  /** The highest top the feet may rest on: `{ y, solid }`, the floor when nothing is under them. */
  function groundUnder(p, o, step) {
    let y = 0, solid = null;
    const reach = o.radius * SUPPORT;
    for (const s of all) {
      if (s.y1 <= y || s.y1 > p.y + step + EPS || !near(s, p, reach) || !there(s)) continue;
      if (distanceTo(p, s.poly) < reach) { y = s.y1; solid = s.solid; }
    }
    return { y, solid };
  }

  function one(body, input, jump) {
    const o = body.settings, p = body.position, v = body.velocity, dt = STEP;
    const gravity = (8 * o.jumpHeight) / (o.jumpTime * o.jumpTime);
    const speed = input.run ? o.run : o.speed, k = Math.min(1, dt * (body.grounded ? GRIP : AIR_GRIP));
    v.x += ((input.x || 0) * speed - v.x) * k; v.z += ((input.z || 0) * speed - v.z) * k;
    if (jump && body.grounded) { v.y = Math.sqrt(2 * gravity * o.jumpHeight); body.grounded = false; }
    if (!body.grounded) v.y -= gravity * dt;

    // sideways, then out of whatever the body above its step height overlaps
    const px = p.x, pz = p.z;
    p.x += v.x * dt; p.z += v.z * dt;
    const step = body.grounded ? o.step : Math.min(o.step, AIR_STEP), low = p.y + step, high = p.y + o.height;
    for (let i = 0; i < PASSES; i++) {
      let moved = pushInside(p, footprint, o.radius);
      for (const s of all) {
        if (s.y1 <= low + EPS || s.y0 >= high - EPS || !near(s, p, o.radius) || !there(s)) continue;
        moved = pushOutOf(p, s.poly, o.radius) || moved;
      }
      if (!moved) break;
    }
    if (!containsPoint(footprint, p.x, p.z)) { p.x = px; p.z = pz; } // squeezed out of the room: stay

    // up or down
    const under = groundUnder(p, o, step);
    let y = p.y + v.y * dt;
    if (v.y > 0) { // the head against the ceiling or the underside of something
      let top = height;
      for (const s of all) if (s.y0 < top && s.y0 >= high - EPS && near(s, p, o.radius) && there(s) && distanceTo(p, s.poly) < o.radius) top = s.y0;
      if (y + o.height > top) { y = Math.max(p.y, top - o.height); v.y = 0; }
    }
    if (y <= under.y) { p.y = under.y; v.y = 0; body.grounded = true; body.on = under.solid; }
    else if (body.grounded && v.y <= 0 && p.y - under.y <= o.step) { p.y = under.y; body.on = under.solid; } // walked off a low edge
    else { p.y = y; body.grounded = false; body.on = null; }
  }

  return {
    createBody({ position = { x: 0, y: 0, z: 0 }, settings = walkSettings() } = {}) {
      const at = { x: position.x, y: position.y, z: position.z };
      return { position: at, velocity: { x: 0, y: 0, z: 0 }, grounded: false, on: null, view: { ...at }, settings, last: { ...at }, left: 0, jump: false };
    },
    place(body, { x, y, z }) {
      Object.assign(body.position, { x, y, z }); Object.assign(body.last, { x, y, z }); Object.assign(body.view, { x, y, z });
      Object.assign(body.velocity, { x: 0, y: 0, z: 0 });
      body.grounded = false; body.on = null; body.left = 0; body.jump = false;
    },
    /** Advance by one frame of `seconds`; returns how many steps it took. A jump asked for is taken once. */
    step(body, input, seconds) {
      body.left += Math.min(MAX_FRAME, Math.max(0, seconds));
      if (input.jump) body.jump = true; // kept until a step takes it: a frame shorter than a step takes none
      let n = 0;
      while (body.left >= STEP) {
        Object.assign(body.last, body.position);
        one(body, input, body.jump);
        body.jump = false; body.left -= STEP; n++;
      }
      const a = body.left / STEP, p = body.position, l = body.last;
      body.view.x = l.x + (p.x - l.x) * a; body.view.y = l.y + (p.y - l.y) * a; body.view.z = l.z + (p.z - l.z) * a;
      return n;
    },
    dispose() { all.length = 0; },
  };
}

export const engine = { name: 'builtin', createWorld };
export default engine;
