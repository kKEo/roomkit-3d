import { describe, it, expect, beforeAll } from 'vitest';
import { physicsContract } from './physics.contract.js';
import { loadEngine, walkSettings } from '../src/physics/engine.js';

// Rapier (src/physics/rapier.js) held to what every engine has to do
physicsContract('rapier');

// what it does beyond the contract: loose items a walking body pushes
describe('items in the "rapier" engine', () => {
  const FRAME = 1 / 60, S = walkSettings();
  const room = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  let engine;
  beforeAll(async () => { engine = await loadEngine('rapier'); });
  const setup = (item = {}, solids = []) => {
    const world = engine.createWorld({ footprint: room, height: 6, solids });
    const body = world.createBody({ position: { x: 0, y: 0, z: 0 }, settings: S });
    const crate = world.createItem({ key: 'crate', size: [0.8, 0.8, 0.8], position: { x: 0, y: 0, z: 2 }, mass: 20, ...item });
    const run = (input, seconds, each) => { for (let t = 0; t < seconds - 1e-9; t += FRAME) { world.step(body, input, FRAME); world.advance(FRAME); each?.(); } };
    run({ x: 0, z: 0 }, 0.3);
    return { world, body, crate, run };
  };

  it('rests on the floor where it was put, and comes to rest', () => {
    const { crate, run, world } = setup();
    run({ x: 0, z: 0 }, 2);
    expect(crate.position.y).toBeCloseTo(0, 2);
    expect(crate.position.z).toBeCloseTo(2, 2);
    expect(crate.moving).toBe(false);
    expect(world.items).toEqual([crate]);
  });

  it('is pushed by a walking body, which it slows, and stays upright', () => {
    const { body, crate, run } = setup();
    let touched = false;
    run({ x: 0, z: 1 }, 1.5, () => { if (body.touched === crate) touched = true; });
    expect(touched).toBe(true);
    expect(crate.position.z).toBeGreaterThan(3.5);
    expect(crate.moving).toBe(true);
    expect(body.position.z).toBeLessThan(crate.position.z - 0.4 - S.radius + 0.05); // behind it, not inside it
    expect(body.position.z).toBeLessThan(S.speed * 1.5 * 0.9); // slower than a free walk
    expect(Math.hypot(crate.rotation.x, crate.rotation.z)).toBeLessThan(1e-6);
    run({ x: 0, z: 0 }, 2);
    expect(crate.moving).toBe(false);
    expect(crate.position.y).toBeCloseTo(0, 2);
  });

  it('stops at the room\'s wall and at a solid, with the body behind it', () => {
    const { body, crate, run } = setup();
    run({ x: 0, z: 1, run: true }, 4);
    expect(crate.position.z).toBeCloseTo(10 - 0.4, 1);
    expect(body.position.z).toBeCloseTo(10 - 0.8 - S.radius, 1);
    const blocked = setup({}, [{ kind: 'object', poly: [[-3, 5], [3, 5], [3, 6], [-3, 6]], y0: 0, y1: 2 }]);
    blocked.run({ x: 0, z: 1, run: true }, 3);
    expect(blocked.crate.position.z).toBeCloseTo(5 - 0.4, 1);
  });

  it('stops a body while someone else\'s world moves it, and follows what it is told', () => {
    const { world, body, crate, run } = setup({ owned: false });
    run({ x: 0, z: 1 }, 1);
    expect(body.position.z).toBeCloseTo(2 - 0.4 - S.radius, 1);
    expect(body.touched).toBe(crate);
    expect(crate.position.z).toBeCloseTo(2, 5);
    expect(crate.moving).toBe(false);
    world.moveItem(crate, { position: { x: 3, y: 0, z: 4 }, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    run({ x: 0, z: 0 }, 0.1);
    expect([crate.position.x, crate.position.z]).toEqual([3, 4]);
    run({ x: 0, z: 1 }, 1); // the way is free now
    expect(body.position.z).toBeGreaterThan(3);
  });

  it('can be taken over and given back', () => {
    const { world, body, crate, run } = setup({ owned: false });
    run({ x: 0, z: 1 }, 0.5);
    world.own(crate, true);
    run({ x: 0, z: 1 }, 1);
    expect(crate.position.z).toBeGreaterThan(3);
    run({ x: 0, z: 0 }, 2);
    const at = crate.position.z;
    world.own(crate, false);
    run({ x: 0, z: 1 }, 1);
    expect(crate.position.z).toBeCloseTo(at, 5);
    expect(body.position.z).toBeCloseTo(at - 0.4 - S.radius, 1);
  });
});
