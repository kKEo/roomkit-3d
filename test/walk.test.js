import { describe, it, expect } from 'vitest';
import { walkMap } from '../src/lib/walkMap.js';
import { walkSettings } from '../src/physics/engine.js';
import { sceneSolids } from '../src/lib/solids.js';
import { inspectScene, readerFromMap } from '../src/config/buildScene.js';
import { lintScene } from '../src/lint/rules.js';
import { describeScene } from '../src/lint/describe.js';
import { walkSurvey } from '../src/lint/walk.js';
import { loadScene } from '../tools/scene/load.js';

const S = walkSettings();
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const solid = (x0, z0, x1, z1, y1, y0 = 0, more = {}) => ({ kind: 'object', poly: rect(x0, z0, x1, z1), y0, y1, ...more });
const room = rect(-5, -5, 5, 5);

describe('walkMap', () => {
  it('keeps a body its radius off the walls', () => {
    const m = walkMap({ footprint: room }, S);
    expect(m.free(0, 0)).toBe(true);
    expect(m.free(4.9, 0)).toBe(false);
    expect(m.free(9, 0)).toBe(false);
    // 9.4 × 9.4 m of a 10 × 10 room, to within a cell
    expect(m.area).toBeGreaterThan(85);
    expect(m.area).toBeLessThan(92);
  });

  it('takes a solid as in the way by its heights alone', () => {
    const at = s => walkMap({ footprint: room, solids: [s] }, S).free(0, 0);
    expect(at(solid(-1, -1, 1, 1, 2))).toBe(false); // a cupboard
    expect(at(solid(-1, -1, 1, 1, S.step))).toBe(true); // a low platform: walked onto
    expect(at(solid(-1, -1, 1, 1, 6, S.height))).toBe(true); // a lamp overhead
    expect(at(solid(-1, -1, 1, 1, 2, 0, { while: { shared: { open: true }, not: true } }))).toBe(true); // a door that can open
  });

  it('finds what can be reached, and what a wall cuts off', () => {
    const wall = solid(-5, -0.1, 5, 0.1, 6), gap = [solid(-5, -0.1, -0.5, 0.1, 6), solid(0.5, -0.1, 5, 0.1, 6)];
    const shut = walkMap({ footprint: room, solids: [wall] }, S), r = shut.reach(0, -3);
    expect(r.has(2, -4)).toBe(true);
    expect(r.has(0, 3)).toBe(false);
    expect(r.area).toBeLessThan(shut.area * 0.55);
    const open = walkMap({ footprint: room, solids: gap }, S), all = open.reach(0, -3);
    expect(all.has(0, 3)).toBe(true);
    expect(all.area).toBeCloseTo(open.area, 5);
    // a 0.5 m gap does not take a 0.6 m body
    const tight = walkMap({ footprint: room, solids: [solid(-5, -0.1, -0.25, 0.1, 6), solid(0.25, -0.1, 5, 0.1, 6)] }, S);
    expect(tight.reach(0, -3).has(0, 3)).toBe(false);
  });

  it('gives the nearest free floor, the spot itself when it is free', () => {
    const m = walkMap({ footprint: room, solids: [solid(-1, -1, 1, 1, 2)] }, S);
    expect(m.nearestFree(3, 3)).toEqual({ x: 3, z: 3, distance: 0 });
    const f = m.nearestFree(0, 0);
    expect(m.free(f.x, f.z)).toBe(true);
    expect(f.distance).toBeGreaterThan(1.2);
    expect(f.distance).toBeLessThan(1.7);
    expect(walkMap({ footprint: rect(0, 0, 0.4, 0.4) }, S).nearestFree(0.2, 0.2)).toBe(null);
    expect(m.reach(0, 0).area).toBe(0);
  });

  it('scales its cells with the body', () => {
    expect(walkMap({ footprint: room }, S).cell).toBeCloseTo(0.2);
    expect(walkMap({ footprint: room }, walkSettings({ eye: 3.2 })).cell).toBeCloseTo(0.4);
  });
});

// a 12 × 12 room split by a wall at z = 0 with one doorway; stop "a" north of it, stop "b" south
const folder = ({ walk = { eye: 1.6 }, opening = {}, a = {}, b = {}, start } = {}) => new Map(Object.entries({
  'scene.json': JSON.stringify({
    title: 'T', room: { width: 12, depth: 12, height: 4, pillars: [], walls: [{ name: 'divider', from: [-6, 0], to: [6, 0], openings: [{ along: 0.5, width: 1.2, height: 2.2, ...opening }] }] },
    camera: { walk, ...(start !== undefined ? { start } : {}) }, poi: ['poi/a.json', 'poi/b.json'],
  }),
  'poi/a.json': JSON.stringify({ id: 'a', label: 'A', objects: [{ type: 'bench', position: [0, 0, -5] }], camera: { position: [0, 1.6, -2], target: [0, 0.5, -5] }, content: { blocks: [{ type: 'markdown', text: 'a' }] }, ...a }),
  'poi/b.json': JSON.stringify({ id: 'b', label: 'B', objects: [{ type: 'bench', position: [0, 0, 5], rotation: [0, 180, 0] }], camera: { position: [0, 1.6, 2], target: [0, 0.5, 5] }, content: { blocks: [{ type: 'markdown', text: 'b' }] }, ...b }),
}));
const build = async files => inspectScene({ name: 's', read: readerFromMap(files), resolveUrl: p => `/s/${p}` });
const findings = async opts => {
  const files = folder(opts), built = await build(files);
  expect(built.errors).toEqual([]);
  return (await lintScene(built, { files, exists: async p => files.has(p) })).filter(f => f.code.startsWith('WALK_'));
};

describe('camera.walk and solid in a scene', () => {
  it('is off by default and takes an eye height', async () => {
    expect((await build(folder({ walk: null }))).scene.camera.walk).toBe(null);
    expect((await build(folder())).scene.camera.walk).toEqual({ engine: 'builtin', eye: 1.6 });
    expect((await build(folder({ walk: { eye: 3, jumpHeight: 2 } }))).scene.camera.walk).toEqual({ engine: 'builtin', eye: 3, jumpHeight: 2 });
  });

  it('reports a misspelt key and an engine there is not', async () => {
    const lines = async walk => (await build(folder({ walk }))).errors.join('\n');
    expect(await lines({ eyes: 1.6 })).toMatch(/camera\.walk.*"eyes".*eye/s);
    expect(await lines({ engine: 'havok' })).toMatch(/camera\.walk\.engine/);
    expect((await build(folder({ walk: { engine: 'rapier' } }))).scene.camera.walk.engine).toBe('rapier');
  });

  it('takes "solid" on an object as false or a condition, nothing else', async () => {
    const obj = solidValue => ({ objects: [{ type: 'bench', position: [0, 0, -5], solid: solidValue }] });
    expect((await build(folder({ a: obj(false) }))).errors).toEqual([]);
    expect((await build(folder({ a: obj({ shared: { k: true } }) }))).errors).toEqual([]);
    expect((await build(folder({ a: obj(true) }))).errors.join('\n')).toMatch(/objects\.0\.solid/);
    expect((await build(folder({ a: obj({ shard: {} }) }))).errors.join('\n')).toMatch(/objects\.0\.solid/);
  });
});

describe('walking checks', () => {
  it('finds nothing in a scene that can be walked round, and nothing at all without camera.walk', async () => {
    expect(await findings()).toEqual([]);
    expect(await findings({ walk: null, opening: { width: 0.4 } })).toEqual([]);
  });

  it('names a doorway too narrow or too low for the body, and the stop it cuts off', async () => {
    const narrow = await findings({ opening: { width: 0.5 } });
    expect(narrow.map(f => f.code)).toEqual(['WALK_DOORWAY', 'WALK_CUT_OFF']);
    expect(narrow[0]).toMatchObject({ level: 'warn', file: 's/scene.json', path: 'room.walls.0.openings.0' });
    expect(narrow[0].message).toMatch(/0\.5 m wide.*too narrow for a body 0\.6 m across and 1\.7 m tall/);
    expect(narrow[1]).toMatchObject({ file: 's/poi/b.json', path: 'camera.position' });
    expect(narrow[1].message).toMatch(/stop "b" cannot be walked to/);
    const low = await findings({ opening: { height: 1.5 } });
    expect(low.map(f => f.code)).toEqual(['WALK_DOORWAY', 'WALK_CUT_OFF']); // the wall over it is in the head's way
    expect(low[0].message).toMatch(/too low/);
  });

  it('measures the doorway against the body the scene sets', async () => {
    expect((await findings({ walk: { eye: 3.2 } })).map(f => f.code)).toContain('WALK_DOORWAY'); // 1.2 m wide, a 1.2 m body
    expect(await findings({ walk: { eye: 3.2 }, opening: { width: 2, height: 3.8 } })).toEqual([]);
  });

  it('counts a locked doorway as open, and an object in it as shut unless it says otherwise', async () => {
    const door = more => ({ objects: [{ type: 'bench', position: [0, 0, 0], scale: [1, 4, 1], props: { width: 2 }, ...more }] });
    expect(await findings({ opening: { lock: { shared: { k: true } } } })).toEqual([]);
    expect((await findings({ a: door() })).map(f => f.code)).toEqual(['WALK_CUT_OFF']);
    expect(await findings({ a: door({ solid: false }) })).toEqual([]);
    expect(await findings({ a: door({ solid: { shared: { k: true }, not: true } }) })).toEqual([]);
  });

  it('says when there is no floor where the page opens or under a stop\'s camera', async () => {
    const boxed = { objects: [{ type: 'bench', position: [0, 0, -2], props: { width: 4 }, scale: [1, 4, 4] }] };
    const start = await findings({ a: boxed });
    expect(start.map(f => f.code)).toEqual(['WALK_START']);
    expect(start[0]).toMatchObject({ file: 's/scene.json', path: 'camera.start' });
    const other = await findings({ a: boxed, start: 'b' });
    expect(other.map(f => f.code)).toEqual(['WALK_CUT_OFF']);
    expect(other[0].message).toMatch(/stop "a" has no free floor under its camera/);
  });
});

describe('the read-back on foot', () => {
  it('says nothing about walking in a scene that is not walked in', async () => {
    const built = await build(folder({ walk: null }));
    expect(describeScene(built.scene, built.pois).join('\n')).not.toMatch(/on foot/);
  });

  it('gives the body, what is in the way and what is reached', async () => {
    const built = await build(folder({ a: { objects: [{ type: 'bench', name: 'seat', position: [0, 0, -5] }, { type: 'bench', name: 'gate', position: [3, 0, -3], solid: { shared: { k: true } } }, { type: 'bench', name: 'ghost', position: [-3, 0, -3], solid: false }] } }));
    const text = describeScene(built.scene, built.pois).join('\n');
    expect(text).toMatch(/on foot: a body 0\.6 m across and 1\.7 m tall with eyes at 1\.6 m; walks 4 m\/s, runs 7 m\/s; steps onto 0\.3 m, jumps 0\.84 m/);
    expect(text).toMatch(/in the way: seat, bench/);
    expect(text).toMatch(/in the way only: gate while k is true/);
    expect(text).toMatch(/gate \(a:1\).*solid to a walking body only while k is true/);
    expect(text).toMatch(/ghost \(a:2\).*not solid to a walking body/);
    expect(text).toMatch(/floor to stand on: \d+ m², 100% of it reached/);
  });
});

describe('the escape room on foot', () => {
  it('can be walked from end to end once its doors open, because a vault door is solid only until then', async () => {
    const { scene, pois } = await loadScene('escape-room');
    const doors = sceneSolids(scene, pois).filter(s => s.type === 'vaultDoor');
    expect(doors).toHaveLength(2);
    expect(doors[0].while).toEqual({ shared: { 'lock:open': true, 'lamps:solved': true }, not: true });
    const s = walkSurvey({ ...scene, camera: { ...scene.camera, walk: { engine: 'builtin', eye: 1.6 } } }, pois);
    expect(s.stops.filter(v => !v.reached).map(v => v.poi.id)).toEqual([]);
    expect(s.reach.area).toBeCloseTo(s.map.area, 5);
  });
});
