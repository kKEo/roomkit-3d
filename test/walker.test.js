import { describe, it, expect, beforeAll } from 'vitest';
import { createWalker, walkInput, stickValue, RUN_AT } from '../src/physics/walker.js';
import { loadEngine } from '../src/physics/engine.js';
import { conditionMet } from '../src/lib/condition.js';
import { loadScene } from '../tools/scene/load.js';

const keys = (...k) => new Set(k);
const r = v => +v.toFixed(6);

describe('walkInput', () => {
  it('turns the keys into a direction in the room, by where the gaze points', () => {
    // yaw 0 looks along +z (south): W goes south, D goes to the walker's right, which is west (−x)
    expect(walkInput({ keys: keys('KeyW'), yaw: 0 })).toMatchObject({ x: 0, z: 1, run: false, jump: false });
    const d = walkInput({ keys: keys('KeyD'), yaw: 0 });
    expect([r(d.x), r(d.z)]).toEqual([-1, 0]);
    // looking east (+x): W goes east, A goes north (−z)
    const e = walkInput({ keys: keys('KeyW'), yaw: Math.PI / 2 });
    expect([r(e.x), r(e.z)]).toEqual([1, 0]);
    const a = walkInput({ keys: keys('KeyA'), yaw: Math.PI / 2 });
    expect([r(a.x), r(a.z)]).toEqual([0, -1]);
  });

  it('never asks for more than full speed, and for nothing when keys cancel', () => {
    const diag = walkInput({ keys: keys('KeyW', 'KeyD'), yaw: 0 });
    expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(1);
    const none = walkInput({ keys: keys('KeyW', 'KeyS'), yaw: 1 });
    expect([r(none.x), r(none.z)]).toEqual([0, 0]);
    expect(walkInput({ keys: keys('KeyQ', 'KeyE'), yaw: 0 })).toMatchObject({ x: 0, z: 0 });
  });

  it('takes the stick as the keys, by how far it is pushed, and runs at full push', () => {
    const half = walkInput({ keys: keys(), stick: { x: 0, y: 0.5 }, yaw: 0 });
    expect([half.x, half.z, half.run]).toEqual([0, 0.5, false]);
    expect(walkInput({ keys: keys(), stick: { x: 0, y: RUN_AT }, yaw: 0 }).run).toBe(true);
    expect(walkInput({ keys: keys('KeyW'), yaw: 0, run: true, jump: true })).toMatchObject({ run: true, jump: true });
  });
});

describe('stickValue', () => {
  it('reads the finger as −1…1, forward up the page, and never longer than 1', () => {
    expect(stickValue(0, 0, 34)).toEqual({ x: 0, y: -0 });
    expect(stickValue(17, 0, 34)).toEqual({ x: 0.5, y: -0 });
    expect(stickValue(0, -34, 34)).toEqual({ x: 0, y: 1 });
    const far = stickValue(300, -400, 34);
    expect([far.x, far.y].map(v => +v.toFixed(6))).toEqual([0.6, 0.8]);
  });
});

describe('createWalker', () => {
  let engine, loaded;
  let open = false;
  const isMet = cond => conditionMet(cond, { shared: () => (open ? true : null), held: () => false });
  const walker = () => createWalker(engine, { ...loaded.scene, camera: { ...loaded.scene.camera, walk: { engine: 'builtin', eye: 1.6 } } }, loaded.pois, isMet);
  const frames = (w, input, seconds, eye = {}) => { for (let t = 0; t < seconds; t += 1 / 60) w.step(input, 1 / 60, eye); return eye; };
  beforeAll(async () => { engine = await loadEngine('builtin'); loaded = await loadScene('escape-room'); });

  it('sets the body down under the camera and lets it drop onto its feet', () => {
    const w = walker();
    expect(w.start({ x: 3, y: 2.6, z: -10 })).toBe(true);
    expect(w.body.position).toMatchObject({ x: 3, y: 1, z: -10 });
    const eye = frames(w, { x: 0, z: 0 }, 1);
    expect(w.body.grounded).toBe(true);
    expect(eye).toMatchObject({ x: 3, z: -10 });
    expect(eye.y).toBeCloseTo(1.6, 5);
  });

  it('stands on the floor at once when asked to settle, and never starts in the ceiling', () => {
    const w = walker();
    w.start({ x: 3, y: 5, z: -10 }, { settle: true });
    expect(w.body.position.y).toBe(0);
    w.start({ x: 3, y: 40, z: -10 });
    expect(w.body.position.y).toBeCloseTo(6 - 1.7);
  });

  it('moves a camera that stood over furniture or outside the room to the nearest free floor', () => {
    const w = walker();
    w.start({ x: -7.5, y: 2, z: -12.2 }); // over the clue desk
    expect(w.map.free(w.body.position.x, w.body.position.z)).toBe(true);
    expect(Math.hypot(w.body.position.x + 7.5, w.body.position.z + 12.2)).toBeLessThan(2);
    w.start({ x: 0, y: 6.5, z: 27 }); // the intro pose, outside the south wall
    expect(w.body.position.z).toBeLessThan(15);
    expect(w.map.free(w.body.position.x, w.body.position.z)).toBe(true);
  });

  it('walks where the input says, with the eyes at eye height, and is stopped by a door until it opens', () => {
    const w = walker();
    open = false;
    w.start({ x: 0, y: 1.6, z: -8 }, { settle: true });
    const eye = frames(w, walkInput({ keys: keys('KeyW'), yaw: 0 }), 2);
    expect(eye.z).toBeLessThan(-5);
    expect(eye.z).toBeGreaterThan(-5.6);
    expect(eye.y).toBeCloseTo(1.6, 5);
    open = true;
    frames(w, walkInput({ keys: keys('KeyW'), yaw: 0 }), 2, eye);
    expect(eye.z).toBeGreaterThan(-3);
    open = false;
  });

  it('lifts the eyes with a jump', () => {
    const w = walker();
    w.start({ x: 3, y: 1.6, z: -10 }, { settle: true });
    frames(w, { x: 0, z: 0 }, 0.2);
    let top = 0;
    const eye = {};
    w.step({ x: 0, z: 0, jump: true }, 1 / 60, eye);
    for (let i = 0; i < 60; i++) { w.step({ x: 0, z: 0 }, 1 / 60, eye); top = Math.max(top, eye.y); }
    expect(top).toBeGreaterThan(1.6 + 0.7);
    expect(eye.y).toBeCloseTo(1.6, 5);
  });
});
