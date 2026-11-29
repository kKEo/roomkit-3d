import RAPIER from '@dimforge/rapier3d-compat';
import { walkSettings } from './engine.js';

/**
 * A second physics engine behind the seam (see ./engine.js for the contract): Rapier, a rigid-body engine in
 * WebAssembly. A scene asks for it with `camera.walk.engine: "rapier"`; it is downloaded only then.
 *
 * The walker is Rapier's kinematic character controller around an upright cylinder; the room is a floor, a ceiling
 * and a wall per edge of the outline; each solid is the convex hull of its prism. What the built-in engine cannot
 * do and this one can is **items**: loose boxes under gravity that a walking body pushes (`createItem`, `advance`).
 *
 * The controller keeps a small gap (SKIN) to everything, so the cylinder is made that much smaller than the body:
 * the body then stops with its own radius at a wall, as the contract asks.
 */

/** The length of one step, seconds: the same as the built-in engine's, so both feel alike at any frame rate. */
export const STEP = 1 / 120;
const MAX_FRAME = 0.25; // a longer frame (a tab that slept) is not caught up
const SKIN = 0.01; // the gap the controller keeps, metres
const GRIP = 12, AIR_GRIP = 3; // how fast the speed over the floor follows what is wished, per second
const AIR_STEP = 0.05; // in the air only an edge this low (m) is stepped onto
const WALL = 0.5; // how thick the room's shell is, metres
const ITEM_GRAVITY = 9.81;
// who meets whom: the room and its solids, loose items, walking bodies (which pass through each other)
const ROOM = 1, ITEM = 2, BODY = 4;
const groups = (member, filter) => ((member << 16) | filter) >>> 0;

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

let started = null;

function createWorld({ footprint, height, solids = [], isMet = () => true }) {
  const world = new RAPIER.World({ x: 0, y: -ITEM_GRAVITY, z: 0 });
  world.timestep = STEP;
  const room = groups(ROOM, ITEM | BODY);
  const fixed = desc => world.createCollider(desc.setCollisionGroups(room));

  // the shell: a floor, a ceiling, and a wall outside each edge of the outline
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, area = 0;
  footprint.forEach(([x, z], i) => {
    const [nx, nz] = footprint[(i + 1) % footprint.length];
    area += x * nz - nx * z;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 + WALL, hz = (z1 - z0) / 2 + WALL;
  fixed(RAPIER.ColliderDesc.cuboid(hx, WALL, hz).setTranslation(cx, -WALL, cz));
  fixed(RAPIER.ColliderDesc.cuboid(hx, WALL, hz).setTranslation(cx, height + WALL, cz));
  const out = area > 0 ? 1 : -1;
  footprint.forEach(([ax, az], i) => {
    const [bx, bz] = footprint[(i + 1) % footprint.length];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    const nx = (out * dz) / len, nz = (-out * dx) / len, turn = Math.atan2(-dz, dx) / 2;
    fixed(RAPIER.ColliderDesc.cuboid(len / 2, height / 2 + WALL, WALL / 2)
      .setTranslation((ax + bx) / 2 + (nx * WALL) / 2, height / 2, (az + bz) / 2 + (nz * WALL) / 2)
      .setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) }));
  });

  // the solids: the convex hull of each prism; one with a condition is switched on and off as it changes
  const byHandle = new Map(); // collider handle → solid
  const conditional = [];
  for (const solid of solids) {
    const points = new Float32Array(solid.poly.length * 6);
    solid.poly.forEach(([x, z], i) => { points.set([x, solid.y0, z, x, solid.y1, z], i * 6); });
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) continue; // an outline with no volume
    const collider = fixed(desc);
    byHandle.set(collider.handle, solid);
    if (solid.while) conditional.push({ solid, collider, there: true });
  }
  let dirty = true; // a collider was added or switched
  function refresh() {
    for (const c of conditional) {
      const there = !!isMet(c.solid.while);
      if (there !== c.there) { c.there = there; c.collider.setEnabled(there); dirty = true; }
    }
    // Rapier looks things up in a picture of the world that only a step redraws: take one of next to no length
    // (a step of no length at all leaves that picture empty the second time)
    if (dirty) { world.timestep = 1e-9; world.step(); world.timestep = STEP; dirty = false; }
  }

  const items = [];
  const byRigid = new Map(); // rigid body handle → item
  let left = 0;
  const readItem = item => {
    const t = item.rigid.translation(), r = item.rigid.rotation();
    item.position.x = t.x; item.position.y = t.y - item.size[1] / 2; item.position.z = t.z;
    item.rotation.x = r.x; item.rotation.y = r.y; item.rotation.z = r.z; item.rotation.w = r.w;
    item.moving = item.owned && !item.rigid.isSleeping();
  };

  function one(body, input, jump) {
    const o = body.settings, p = body.position, v = body.velocity, dt = STEP, ctl = body.controller;
    const gravity = (8 * o.jumpHeight) / (o.jumpTime * o.jumpTime);
    const speed = input.run ? o.run : o.speed, k = Math.min(1, dt * (body.grounded ? GRIP : AIR_GRIP));
    v.x += ((input.x || 0) * speed - v.x) * k; v.z += ((input.z || 0) * speed - v.z) * k;
    if (jump && body.grounded) { v.y = Math.sqrt(2 * gravity * o.jumpHeight); body.grounded = false; }
    if (!body.grounded) v.y -= gravity * dt;

    if (body.grounded) { ctl.enableAutostep(o.step + SKIN, o.radius * 0.5, false); ctl.enableSnapToGround(o.step + SKIN); }
    else { ctl.enableAutostep(Math.min(o.step, AIR_STEP), o.radius * 0.5, false); ctl.disableSnapToGround(); }
    // on the ground a small push down keeps the controller in touch with what is under the feet
    const want = { x: v.x * dt, y: body.grounded ? -2 * SKIN : v.y * dt, z: v.z * dt };
    ctl.computeColliderMovement(body.collider, want, undefined, groups(BODY, ROOM | ITEM));
    const m = ctl.computedMovement();
    if (want.x || want.z) { p.x += m.x; p.z += m.z; } // a body that stands still is not slid by the push down
    p.y += m.y;

    // a loose item the body is up against: the caller may want to take it over (see `own`). The controller does not
    // report what it already rests against, so ask what a slightly wider body would overlap.
    if (items.length) {
      const hit = world.intersectionWithShape({ x: p.x, y: p.y + o.height / 2, z: p.z }, UPRIGHT, body.reach, undefined, groups(BODY, ITEM));
      const parent = hit?.parent();
      if (parent && byRigid.has(parent.handle)) body.touched = byRigid.get(parent.handle);
    }
    const rising = v.y > 0;
    if (rising && m.y < want.y - 1e-6) v.y = 0; // the head against the ceiling or the underside of something
    const grounded = !rising && ctl.computedGrounded();
    let on = null, top = null;
    if (grounded) {
      // what the feet rest on: the highest thing hit from above
      for (let i = 0, n = ctl.numComputedCollisions(); i < n; i++) {
        const c = ctl.computedCollision(i, body.hit);
        if (!c || !c.collider || c.normal1.y < 0.7) continue;
        const solid = byHandle.get(c.collider.handle) ?? null;
        const y = solid ? solid.y1 : c.collider.parent() ? null : 0;
        if (y != null && (top == null || y > top)) { top = y; on = solid; }
      }
      if (top == null && body.grounded && Math.abs(p.y - body.top) < 2 * SKIN) { top = body.top; on = body.on; } // nothing new was hit: still where it stood
      if (top != null && Math.abs(p.y - top) < 3 * SKIN) p.y = top; // exactly on the surface, not a skin above it
      v.y = 0;
    }
    body.grounded = grounded; body.on = grounded ? on : null; body.top = grounded ? (top ?? p.y) : 0;
    body.collider.setTranslation({ x: p.x, y: p.y + o.height / 2, z: p.z });
  }

  return {
    createBody({ position = { x: 0, y: 0, z: 0 }, settings = walkSettings() } = {}) {
      const at = { x: position.x, y: position.y, z: position.z };
      const collider = world.createCollider(RAPIER.ColliderDesc.cylinder(settings.height / 2 - SKIN, settings.radius - SKIN)
        .setTranslation(at.x, at.y + settings.height / 2, at.z).setCollisionGroups(groups(BODY, 0)));
      const controller = world.createCharacterController(SKIN);
      controller.setUp({ x: 0, y: 1, z: 0 });
      controller.setSlideEnabled(true);
      controller.setMaxSlopeClimbAngle(Math.PI / 4);
      controller.setApplyImpulsesToDynamicBodies(true);
      controller.setCharacterMass(70 * (settings.eye / 1.6) ** 3);
      dirty = true;
      return { position: at, velocity: { x: 0, y: 0, z: 0 }, grounded: false, on: null, view: { ...at }, settings, last: { ...at }, left: 0, jump: false, top: 0, touched: null, collider, controller, reach: new RAPIER.Cylinder(settings.height / 2 - 4 * SKIN, settings.radius + 6 * SKIN), hit: new RAPIER.CharacterCollision() };
    },
    place(body, { x, y, z }) {
      Object.assign(body.position, { x, y, z }); Object.assign(body.last, { x, y, z }); Object.assign(body.view, { x, y, z });
      Object.assign(body.velocity, { x: 0, y: 0, z: 0 });
      body.grounded = false; body.on = null; body.left = 0; body.jump = false; body.top = 0;
      body.collider.setTranslation({ x, y: y + body.settings.height / 2, z });
    },
    /** Advance a body by one frame of `seconds`; returns how many steps it took. A jump asked for is taken once. */
    step(body, input, seconds) {
      body.left += Math.min(MAX_FRAME, Math.max(0, seconds));
      if (input.jump) body.jump = true;
      body.touched = null;
      let n = 0;
      while (body.left >= STEP) {
        refresh();
        Object.assign(body.last, body.position);
        one(body, input, body.jump);
        body.jump = false; body.left -= STEP; n++;
      }
      const a = body.left / STEP, p = body.position, l = body.last;
      body.view.x = l.x + (p.x - l.x) * a; body.view.y = l.y + (p.y - l.y) * a; body.view.z = l.z + (p.z - l.z) * a;
      return n;
    },

    /**
     * A loose box: `size` [width, height, depth], `position` of the middle of its underside, `yaw` in radians,
     * `mass` in kilograms. It is read, never written: `position`, `rotation` (a quaternion), `moving` (false once it
     * has come to rest) and `owned`. An item that is `owned` is moved by this world; one that is not follows what
     * `moveItem` says (someone else's world moves it), and still stops a body.
     */
    createItem({ key = null, size = [1, 1, 1], position = { x: 0, y: 0, z: 0 }, yaw = 0, mass = 20, owned = true } = {}) {
      const rigid = world.createRigidBody((owned ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased())
        .setTranslation(position.x, position.y + size[1] / 2, position.z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        .enabledRotations(false, true, false) // it slides and turns, it does not tip over
        .setLinearDamping(0.4).setAngularDamping(0.8));
      world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
        .setMass(mass).setFriction(0.8).setRestitution(0).setCollisionGroups(groups(ITEM, ROOM | ITEM | BODY)), rigid);
      const item = { key, size, mass, owned, moving: false, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, rigid };
      readItem(item);
      items.push(item);
      byRigid.set(rigid.handle, item);
      dirty = true;
      return item;
    },
    /** Whether this world moves the item (true) or follows `moveItem` (false). */
    own(item, owned) {
      if (item.owned === owned) return;
      item.owned = owned;
      item.rigid.setBodyType(owned ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true);
    },
    /** Where an item that is not owned is now: `position` (its underside) and `rotation` (a quaternion). */
    moveItem(item, { position, rotation }) {
      const at = { x: position.x, y: position.y + item.size[1] / 2, z: position.z };
      if (item.owned) { item.rigid.setTranslation(at, true); item.rigid.setRotation(rotation, true); }
      else { item.rigid.setNextKinematicTranslation(at); item.rigid.setNextKinematicRotation(rotation); }
    },
    /** Advance the items by one frame of `seconds`; returns how many steps it took. */
    advance(seconds) {
      left += Math.min(MAX_FRAME, Math.max(0, seconds));
      let n = 0;
      while (left >= STEP) { refresh(); world.step(); left -= STEP; n++; }
      if (n) for (const item of items) readItem(item);
      return n;
    },
    items,
    dispose() { world.free(); items.length = 0; byRigid.clear(); byHandle.clear(); conditional.length = 0; },
  };
}

export const engine = {
  name: 'rapier',
  /** Rapier is WebAssembly: it has to start before a world is made. */
  ready: () => (started ??= RAPIER.init()),
  createWorld,
};
export default engine;
