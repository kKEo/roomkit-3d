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

describe('sceneSolids and objects', () => {
  const box = { min: [-1, 0, -0.5], max: [1, 2, 0.5], mount: 'floor' };
  const registry = solids => new Map([['thing', { geometry: () => box, ...(solids ? { solids: () => solids } : {}) }]]);
  const scene = (obj, solids) => ({ name: 't', room: withFootprint({ width: 20, depth: 20, height: 6, pillars: [] }), decor: [{ type: 'thing', position: [3, 0, 0], rotation: [0, 0, 0], scale: 1, props: {}, ...obj }], registry: registry(solids) });

  it('makes an object solid by its type\'s box', () => {
    const [s] = sceneSolids(scene({ name: 'crate' }));
    expect(s).toMatchObject({ kind: 'object', key: 'decor:0', type: 'thing', name: 'crate', y0: 0, y1: 2 });
    expect(s.while).toBeUndefined();
    expect(s.poly.map(p => p.map(v => +v.toFixed(6)))).toEqual([[2, -0.5], [4, -0.5], [4, 0.5], [2, 0.5]]);
  });

  it('leaves out an object that says it is not solid, and one that is tilted', () => {
    expect(sceneSolids(scene({ solid: false }))).toEqual([]);
    expect(sceneSolids(scene({ rotation: [30, 0, 0] }))).toEqual([]);
  });

  it('carries an object\'s condition', () => {
    expect(sceneSolids(scene({ solid: { held: ['gate'] } }))[0].while).toEqual({ held: ['gate'] });
  });

  it('takes a type\'s own solids in place of its box, each with its condition', () => {
    const parts = [{ min: [-1, 0, -0.5], max: [-0.8, 2, 0.5] }, { min: [-0.8, 0, -0.5], max: [1, 2, 0.5], while: { shared: { open: true }, not: true } }];
    const solids = sceneSolids(scene({ scale: 2 }, parts));
    expect(solids).toHaveLength(2);
    expect(solids[0].while).toBeUndefined();
    expect(solids[0].y1).toBe(4);
    expect(solids[0].poly[0].map(v => +v.toFixed(6))).toEqual([1, -1]);
    expect(solids[1].while).toEqual({ shared: { open: true }, not: true });
    // the object's own word wins over its type's
    expect(sceneSolids(scene({ solid: { held: ['k'] } }, parts)).map(s => s.while)).toEqual([{ held: ['k'] }, { held: ['k'] }]);
    expect(sceneSolids(scene({}, []))).toEqual([]);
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
    await expect(loadEngine('nope')).rejects.toThrow(/unknown physics engine "nope" \(known: builtin, rapier\)/);
  });

  it('takes another engine and waits for it to be ready', async () => {
    let ready = false;
    registerEngine('twin', async () => ({ default: { name: 'twin', ready: async () => { ready = true; }, createWorld: () => ({}) } }));
    expect(engineNames()).toEqual(['builtin', 'rapier', 'twin']);
    expect((await loadEngine('twin')).name).toBe('twin');
    expect(ready).toBe(true);
    expect((await loadEngine()).name).toBe('builtin');
  });
});
