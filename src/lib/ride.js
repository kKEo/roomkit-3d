/*
 * How a visitor's figure moves between the places the network reports (src/scene/Avatars.jsx). The network gives a
 * position a few times a second; the figure does not jump to it but follows it, so a late or missing pose shows as
 * a glide from where the figure was last drawn to where the visitor now is. From how fast it follows, the figure
 * leans: forward while it runs forward, back while it runs backward, the way a rider holds a segway.
 *
 * Plain numbers, no three.js: the tests run it in Node.
 */

export const RIDE = Object.freeze({
  follow: 0.1,      // seconds the figure takes to close most of the gap to a new position, over the floor
  followY: 0.05,    // the same for height: shorter, so a jump keeps its peak
  turn: 0.1,        // seconds to turn most of the way to a new heading
  leanMax: 0.26,    // radians (15°), the lean at `leanSpeed` and faster
  leanSpeed: 3.5,   // metres a second
  leanTime: 0.18,   // seconds the lean takes to follow a change of speed
});

/** One axis of a critically damped follow: no overshoot, and the speed changes smoothly. Returns `[x, v]`. */
function damp(x, v, target, time, dt) {
  const omega = 2 / time, k = omega * dt;
  const decay = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
  const gap = x - target, push = (v + omega * gap) * dt;
  return [target + (gap + push) * decay, (v - omega * push) * decay];
}

/** The angle `a` brought within half a turn of `b`. */
const near = (a, b) => a + Math.round((b - a) / (2 * Math.PI)) * 2 * Math.PI;

/**
 * Moves a figure one frame towards where its visitor is. `ride` is the figure's state from the frame before, or
 * null for a visitor seen for the first time, who is put on the spot; `position` is `[x, y, z]`, `yaw` the heading
 * in radians (0 looks along +Z), `dt` seconds. Returns the state: `p` the drawn position, `v` its speed, `yaw`,
 * `lean` (radians, positive forward) and `spin` (radians a wheel of radius `wheelR` has turned).
 * `lean: false` keeps the figure upright and its wheels still (reduced motion, or a figure with no segway).
 */
export function stepRide(ride, position, yaw, dt, { lean = true, wheelR = 0.2 } = {}) {
  if (!ride) return { p: [...position], v: [0, 0, 0], yaw, lean: 0, spin: 0 };
  if (!(dt > 0)) return ride;
  const { p, v } = ride;
  for (let i = 0; i < 3; i++) [p[i], v[i]] = damp(p[i], v[i], position[i], i === 1 ? RIDE.followY : RIDE.follow, dt);
  ride.yaw = near(ride.yaw, yaw);
  ride.yaw += (yaw - ride.yaw) * (1 - Math.exp(-dt / RIDE.turn));
  // the speed along the way the figure faces: sideways steps do not lean it
  const forward = v[0] * Math.sin(ride.yaw) + v[2] * Math.cos(ride.yaw);
  const want = lean ? Math.max(-1, Math.min(1, forward / RIDE.leanSpeed)) * RIDE.leanMax : 0;
  ride.lean += (want - ride.lean) * (1 - Math.exp(-dt / RIDE.leanTime));
  if (lean) ride.spin = (ride.spin + forward * dt / wheelR) % (2 * Math.PI);
  return ride;
}
