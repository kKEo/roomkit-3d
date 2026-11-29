import { describe, it, expect } from 'vitest';
import { engineNames, loadEngine, registerEngine, walkSettings } from '../src/physics/engine.js';
import { sceneSolids } from '../src/lib/solids.js';
import { withFootprint } from '../src/lib/footprint.js';
import { conditionMet } from '../src/lib/condition.js';

// the seam itself (src/physics/engine.js) and the solids every engine is given (src/lib/solids.js)

describe('sceneSolids', () => {
  const room = withFootprint({ width: 20, depth: 20, height: 6, pillars: [[5, 5]], walls: [{ name: 'divider', from: [-10, 0], to: [10, 0], thickness: 0.2, openings: [{ along: 0.5, width: 1.4, height: 2.4, lock: { shared: { open: true }, message: 'shut' } }] }] });

  it('lists pillars, wall pieces and locked doorways as prisms', () => {
    const solids = sceneSolids({ name: 't', room, decor: [], registry: new Map() });
    expect(solids.map(s => s.kind).sort()).toEqual(['doorway', 'pillar', 'wall', 'wall', 'wall']);
    for (const s of solids) { expect(s.poly).toHaveLength(4); expect(s.y1).toBeGreaterThan(s.y0); }
    const lintel = solids.find(s => s.kind === 'wall' && s.y0 > 0);
    expect(lintel.y0).toBe(2.4);
  });

  it('makes a locked doorway solid until its lock opens, without the lock\'s message', () => {
    const door = sceneSolids({ name: 't', room, decor: [], registry: new Map() }).find(s => s.kind === 'doorway');
    expect(door.while).toEqual({ shared: { open: true }, not: true });
    expect([door.y0, door.y1]).toEqual([0, 2.4]);
    const read = v => ({ shared: () => v, held: () => false });
    expect(conditionMet(door.while, read(null))).toBe(true);
    expect(conditionMet(door.while, read(true))).toBe(false);
  });
});

describe('walkSettings', () => {
  it('is a person by default and keeps proportion to the eye height', () => {
    const s = walkSettings(), big = walkSettings({ eye: 3.2 });
    expect(s).toMatchObject({ eye: 1.6, radius: 0.3, height: 1.7, speed: 4, run: 7, step: 0.3, jumpHeight: 0.84 });
    expect(big).toMatchObject({ radius: 0.6, height: 3.4, speed: 8, run: 14, step: 0.6, jumpHeight: 1.68, jumpTime: s.jumpTime });
  });

  it('takes a written value over the proportion', () => {
    expect(walkSettings({ eye: 3.2, speed: 5, jumpHeight: 1 })).toMatchObject({ speed: 5, run: 8.75, jumpHeight: 1, step: 0.6 });
  });
});

describe('loadEngine', () => {
  it('names the engines it knows when asked for another', async () => {
    await expect(loadEngine('nope')).rejects.toThrow(/unknown physics engine "nope" \(known: builtin\)/);
  });

  it('takes another engine and waits for it to be ready', async () => {
    let ready = false;
    registerEngine('twin', async () => ({ default: { name: 'twin', ready: async () => { ready = true; }, createWorld: () => ({}) } }));
    expect(engineNames()).toEqual(['builtin', 'twin']);
    expect((await loadEngine('twin')).name).toBe('twin');
    expect(ready).toBe(true);
    expect((await loadEngine()).name).toBe('builtin');
  });
});
