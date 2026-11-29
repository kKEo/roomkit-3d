import { describe, it, expect, beforeAll } from 'vitest';
import { loadEngine, walkSettings } from '../src/physics/engine.js';
import { sceneSolids } from '../src/lib/solids.js';
import { conditionMet } from '../src/lib/condition.js';
import { loadScene } from '../tools/scene/load.js';

/**
 * What every physics engine has to do (src/physics/engine.js), whichever it is: call `physicsContract(name)` from
 * a test file per engine. The numbers allow for engines that differ in how a move feels, not in what it does.
 */
export function physicsContract(name) {
  const FRAME = 1 / 60;
  const S = walkSettings(); // a person: eyes at 1.6 m
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const block = (x0, z0, x1, z1, y1, y0 = 0) => ({ kind: 'object', poly: rect(x0, z0, x1, z1), y0, y1 });
  let engine;
  beforeAll(async () => { engine = await loadEngine(name); });

  // a 20 × 20 room, 6 m high, with these solids
  const world = (solids = [], isMet) => engine.createWorld({ footprint: rect(-10, -10, 10, 10), height: 6, solids, isMet });
  /** Run `seconds` of frames; `input` is an object or (body, t) => input; `each` sees the body after every frame. */
  const run = (w, body, input, seconds, each, frame = FRAME) => {
    for (let t = 0; t < seconds - 1e-9; t += frame) {
      w.step(body, typeof input === 'function' ? input(body, t) : input, frame);
      each?.(body, t);
    }
    return body;
  };
  const still = { x: 0, z: 0 };
  const standing = (w, x = 0, z = 0) => run(w, w.createBody({ position: { x, y: 0, z }, settings: S }), still, 0.2);

  describe(`physics engine "${name}"`, () => {
    it('is the engine asked for', () => {
      expect(engine.name).toBe(name);
    });

    it('falls to the floor and stays on it', () => {
      const w = world(), b = w.createBody({ position: { x: 0, y: 3, z: 0 }, settings: S });
      let landed = null;
      run(w, b, still, 2, (body, t) => { if (body.grounded && landed == null) landed = t; });
      expect(b.position.y).toBeCloseTo(0, 5);
      expect(b.grounded).toBe(true);
      expect(b.on).toBe(null);
      expect(landed).toBeGreaterThan(0.4);
      expect(landed).toBeLessThan(0.8);
    });

    it('walks at the walking speed and runs faster', () => {
      const w = world(), b = standing(w, -8, 0);
      run(w, b, { x: 1, z: 0 }, 1);
      const x1 = b.position.x;
      run(w, b, { x: 1, z: 0 }, 1);
      expect(b.position.x - x1).toBeCloseTo(S.speed, 1);
      const c = standing(w, -8, 3);
      run(w, c, { x: 1, z: 0, run: true }, 1);
      const x2 = c.position.x;
      run(w, c, { x: 1, z: 0, run: true }, 1);
      expect(c.position.x - x2).toBeCloseTo(S.run, 1);
      expect(b.position.y).toBe(0);
    });

    it('stops at the room\'s wall, the body\'s radius short of it, and slides along it', () => {
      const w = world(), b = standing(w, 5, 0);
      run(w, b, { x: 1, z: 0, run: true }, 3);
      expect(b.position.x).toBeCloseTo(10 - S.radius, 2);
      const z0 = b.position.z;
      run(w, b, { x: 0.7071, z: 0.7071 }, 1);
      expect(b.position.x).toBeCloseTo(10 - S.radius, 2);
      expect(b.position.z).toBeGreaterThan(z0 + 1);
    });

    it('is stopped by a solid and never ends inside one', () => {
      const w = world([block(2, -3, 4, 3, 2)]), b = standing(w, 0, 0);
      run(w, b, { x: 1, z: 0, run: true }, 2);
      expect(b.position.x).toBeCloseTo(2 - S.radius, 2);
    });

    it('cannot be pushed through a thin wall by slow frames', () => {
      for (const frame of [1 / 60, 0.05, 0.1, 0.25]) {
        const w = world([block(5, -10, 5.2, 10, 6)]), b = standing(w, 0, 0);
        run(w, b, { x: 1, z: 0, run: true }, 4, null, frame);
        expect(b.position.x, `${frame * 1000} ms frames`).toBeLessThan(5);
      }
    });

    it('jumps to the height and for the time its settings give', () => {
      const w = world(), b = standing(w);
      let top = 0, air = 0;
      run(w, b, (_, t) => ({ x: 0, z: 0, jump: t === 0 }), 2, body => { top = Math.max(top, body.position.y); if (!body.grounded) air += FRAME; });
      expect(top).toBeGreaterThan(S.jumpHeight * 0.9);
      expect(top).toBeLessThan(S.jumpHeight * 1.1);
      expect(air).toBeGreaterThan(S.jumpTime * 0.8);
      expect(air).toBeLessThan(S.jumpTime * 1.2);
      expect(b.grounded).toBe(true);
    });

    it('does not jump again in the air', () => {
      const w = world(), b = standing(w);
      let top = 0;
      run(w, b, { x: 0, z: 0, jump: true }, 0.4, body => { top = Math.max(top, body.position.y); });
      expect(top).toBeLessThan(S.jumpHeight * 1.1);
    });

    it('stops its head at the ceiling and under a lintel', () => {
      const low = engine.createWorld({ footprint: rect(-10, -10, 10, 10), height: 2, solids: [] });
      const b = standing(low);
      let top = 0;
      run(low, b, (_, t) => ({ x: 0, z: 0, jump: t === 0 }), 1.5, body => { top = Math.max(top, body.position.y); });
      expect(top).toBeCloseTo(2 - S.height, 2);
      const w = world([block(-1, -1, 1, 1, 6, 2.1)]), c = standing(w);
      top = 0;
      run(w, c, (_, t) => ({ x: 0, z: 0, jump: t === 0 }), 1.5, body => { top = Math.max(top, body.position.y); });
      expect(top).toBeCloseTo(2.1 - S.height, 2);
      expect(c.position.x).toBeCloseTo(0, 5);
    });

    it('walks onto an edge within its step height, and off it again without falling', () => {
      const w = world([block(-1, 2, 1, 4, S.step)]), b = standing(w);
      let on = 0, fell = false;
      run(w, b, { x: 0, z: 1 }, 2, body => { if (body.on) on++; if (!body.grounded) fell = true; });
      expect(on).toBeGreaterThan(10);
      expect(fell).toBe(false);
      expect(b.position.z).toBeGreaterThan(4.5);
      expect(b.position.y).toBe(0);
    });

    it('is blocked by an edge above its step height', () => {
      const w = world([block(-1, 2, 1, 4, S.step + 0.05)]), b = standing(w);
      run(w, b, { x: 0, z: 1 }, 2);
      expect(b.position.z).toBeCloseTo(2 - S.radius, 2);
      expect(b.position.y).toBe(0);
    });

    it('jumps onto a bench it cannot walk onto, and says what it stands on', () => {
      const bench = block(-2, 2, 2, 3, 0.7), w = world([bench]), b = standing(w, 0, 0);
      let jumped = false;
      run(w, b, body => { const j = !jumped && body.position.z > 0.9; if (j) jumped = true; return body.on ? still : { x: 0, z: 1, jump: j }; }, 1.5);
      expect(b.position.y).toBeCloseTo(0.7, 5);
      expect(b.grounded).toBe(true);
      expect(b.on).toBe(bench);
    });

    it('does not get onto what is higher than its jump', () => {
      const w = world([block(-2, 2, 2, 3, S.jumpHeight + 0.3)]), b = standing(w, 0, 0);
      let jumped = false;
      run(w, b, body => { const j = !jumped && body.position.z > 0.9; if (j) jumped = true; return { x: 0, z: 1, jump: j }; }, 2);
      expect(b.position.y).toBe(0);
      expect(b.position.z).toBeLessThan(2);
    });

    it('passes under what starts above its head', () => {
      const w = world([block(-10, 2, 10, 3, 6, S.height + 0.05)]), b = standing(w);
      run(w, b, { x: 0, z: 1 }, 1.5);
      expect(b.position.z).toBeGreaterThan(3.5);
    });

    it('treats a solid with a condition as there only while the condition holds', () => {
      let open = false;
      const door = { ...block(-10, 2, 10, 2.2, 6), while: { shared: { 'door:open': true }, not: true } };
      const w = world([door], cond => conditionMet(cond, { shared: () => open, held: () => false })), b = standing(w);
      run(w, b, { x: 0, z: 1 }, 1.5);
      expect(b.position.z).toBeCloseTo(2 - S.radius, 2);
      open = true;
      run(w, b, { x: 0, z: 1 }, 1.5);
      expect(b.position.z).toBeGreaterThan(3);
    });

    it('scales with the eye height a scene sets', () => {
      const big = walkSettings({ eye: 3.2 }), w = world([block(-1, 2, 1, 4, 0.55)]);
      const b = run(w, w.createBody({ position: { x: 0, y: 0, z: 0 }, settings: big }), still, 0.2);
      run(w, b, { x: 0, z: 1 }, 0.6); // 0.55 m is within a giant's step
      expect(b.position.y).toBeCloseTo(0.55, 5);
      let top = 0;
      run(w, b, (_, t) => ({ x: 0, z: 0, jump: t === 0 }), 2, body => { top = Math.max(top, body.position.y); });
      expect(top - 0.55).toBeGreaterThan(big.jumpHeight * 0.9);
    });

    it('gives a position to draw that stays between its steps', () => {
      const w = world(), b = standing(w, -5, 0);
      let last = b.view.x, back = false;
      run(w, b, { x: 1, z: 0 }, 1, body => { if (body.view.x < last - 1e-9) back = true; last = body.view.x; }, 0.007);
      expect(back).toBe(false);
      expect(Math.abs(b.view.x - b.position.x)).toBeLessThan(S.speed * 0.02);
    });

    it('ends in nearly the same place whatever the frame rate', () => {
      const end = frame => { const w = world([block(2, -3, 4, 3, 2)]), b = standing(w, -6, -6); run(w, b, (_, t) => ({ x: Math.cos(t), z: Math.sin(t), run: true }), 6, null, frame); return b.position; };
      const a = end(1 / 60), c = end(1 / 20);
      expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeLessThan(0.6);
    });

    it('can be put somewhere by hand', () => {
      const w = world(), b = standing(w);
      run(w, b, { x: 1, z: 0 }, 0.5);
      w.place(b, { x: 3, y: 0, z: 3 });
      expect([b.position.x, b.position.z, b.view.x, b.velocity.x]).toEqual([3, 3, 3, 0]);
    });

    describe('in a shipped scene (escape-room)', () => {
      let scene, solids;
      const sceneWorld = isMet => engine.createWorld({ footprint: scene.room.footprint, height: scene.room.height, solids, isMet });
      beforeAll(async () => {
        const loaded = await loadScene('escape-room');
        scene = loaded.scene; solids = sceneSolids(scene, loaded.pois);
      });

      it('stops at the wall between the rooms and at a locked doorway', () => {
        const w = sceneWorld(() => true), b = standing(w, 3, -8);
        run(w, b, { x: 0, z: 1, run: true }, 2);
        expect(b.position.z).toBeCloseTo(-5.1 - S.radius, 2);
        const d = standing(w, 0, -8);
        run(w, d, { x: 0, z: 1, run: true }, 2);
        expect(d.position.z).toBeLessThan(-5);
      });

      it('goes down onto a pressure plate and knows it is on it', () => {
        const w = sceneWorld(() => true), b = standing(w, -7, -4);
        const seen = new Set();
        run(w, b, { x: 0, z: 1 }, 0.6, body => { if (body.on) seen.add(body.on.type); });
        expect([...seen]).toEqual(['plate']);
        expect(b.position.y).toBeCloseTo(0.1, 5);
        run(w, b, { x: 0, z: 1 }, 1);
        expect(b.on).toBe(null);
        expect(b.position.y).toBe(0);
      });
    });
  });
}
