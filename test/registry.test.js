import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { PREFABS, PREFAB_TYPES, BUILTIN, BUILTIN_REGISTRY, createRegistry, normalisePrefab } from '../src/prefabs/registry.js';

describe('PREFABS', () => {
  it.each(PREFAB_TYPES)('%s: defaults validate, unknown keys are rejected, placement is finite', type => {
    const m = PREFABS[type];
    expect(m.schema.parse({})).toEqual(m.props);
    expect(m.schema.safeParse({ notAProp: 1 }).success).toBe(false);
    expect(Array.isArray(m.media)).toBe(true);
    const h = m.placement(m.props);
    for (const v of [...h.focus, ...h.markerOffset, h.cameraDistance, h.cameraHeight ?? 0]) expect(Number.isFinite(v)).toBe(true);
  });

  it.each(PREFAB_TYPES)('%s: geometry is a box that sits on its mount and holds the camera focus', type => {
    const m = PREFABS[type];
    const g = m.geometry(m.props);
    expect(g.min.every((v, i) => v < g.max[i] || (v === g.max[i] && i === 2))).toBe(true);
    if (g.mount === 'floor') expect(g.min[1]).toBe(0);
    if (g.mount === 'wall') expect(g.min[2]).toBe(0); // the back of the box is the wall surface
    const f = m.placement(m.props).focus;
    f.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(g.min[i] - 1.5); expect(v).toBeLessThanOrEqual(g.max[i] + 1.5); });
  });

  it('geometry follows the size props', () => {
    const box = (type, props) => PREFABS[type].geometry(PREFABS[type].schema.parse(props));
    expect(box('bench', { width: 8 }).max[0]).toBe(4);
    expect(box('pictureFrame', { width: 4, height: 2 }).min).toEqual([-2, -1, 0]);
    expect(box('desk', { chair: false }).max[2]).toBeLessThan(box('desk', {}).max[2]);
    expect(box('serverRack', { count: 8 }).max[0]).toBeGreaterThan(box('serverRack', {}).max[0]);
    expect(box('primitive', { shape: 'box', args: [2, 4, 6] }).max).toEqual([1, 2, 3]);
    expect(box('primitive', { shape: 'box', args: [2] })).toBe(null); // args that do not say the size
  });

  it('media keys point at string-or-null props that exist', () => {
    for (const type of PREFAB_TYPES) {
      for (const key of PREFABS[type].media) {
        const [head] = key.split('.');
        expect(head.replace('[]', '') in PREFABS[type].props, `${type}.${key}`).toBe(true);
      }
    }
  });
});

describe('normalisePrefab and registries', () => {
  const lamp = {
    schema: z.strictObject({ height: z.number().positive().default(1.8) }),
    hotspots: ['shade'],
    placement: p => ({ focus: [0, p.height, 0], cameraDistance: 4, cameraHeight: 2, markerOffset: [0, p.height + 0.6, 0] }),
  };

  it('fills media, props and a hotspots function, and keeps extra fields', () => {
    const m = normalisePrefab('lamp', { ...lamp, url: 'u' });
    expect(m.props).toEqual({ height: 1.8 });
    expect(m.media).toEqual([]);
    expect(m.hotspots(m.props)).toEqual(['shade']);
    expect(m.url).toBe('u');
  });

  it('solids is optional, a function of the props giving boxes with an optional condition', () => {
    expect(normalisePrefab('lamp', lamp).solids).toBe(null);
    const parts = [{ min: [0, 0, 0], max: [1, 2, 1], extra: 1 }, { min: [1, 0, 0], max: [2, 2, 1], while: { shared: { open: true }, not: true } }];
    const m = normalisePrefab('lamp', { ...lamp, solids: () => parts });
    expect(m.solids(m.props)).toEqual([{ min: [0, 0, 0], max: [1, 2, 1] }, { min: [1, 0, 0], max: [2, 2, 1], while: { shared: { open: true }, not: true } }]);
    expect(normalisePrefab('lamp', { ...lamp, solids: () => [] }).solids({})).toEqual([]);
    expect(() => normalisePrefab('lamp', { ...lamp, solids: [] })).toThrow(/"solids" must be a function/);
    expect(() => normalisePrefab('lamp', { ...lamp, solids: () => [{ min: [1, 0, 0], max: [0, 1, 1] }] })).toThrow(/"solids" must return/);
    expect(() => normalisePrefab('lamp', { ...lamp, solids: () => [{ min: [0, 0, 0], max: [1, 1, 1], while: { shard: {} } }] })).toThrow(/"solids" must return/);
  });

  it('keys is optional, a function of the props, and gets both lists', () => {
    expect(normalisePrefab('lamp', lamp).keys(lamp.schema.parse({}))).toEqual({ writes: [], holds: [] });
    const m = normalisePrefab('lamp', { ...lamp, keys: p => ({ writes: [`lamp:${p.height}`] }) });
    expect(m.keys(m.props)).toEqual({ writes: ['lamp:1.8'], holds: [] });
    expect(() => normalisePrefab('lamp', { ...lamp, keys: ['x'] })).toThrow(/"keys" must be a function/);
    expect(() => normalisePrefab('lamp', { ...lamp, keys: () => ({ holds: [''] }) })).toThrow(/non-empty strings/);
    expect(PREFABS.controlDesk.keys(PREFABS.controlDesk.schema.parse({ switch: { key: 'power' } }))).toEqual({ writes: ['power'], holds: [] });
  });

  it('geometry is optional, checked when given, and gets its defaults', () => {
    expect(normalisePrefab('lamp', lamp).geometry).toBe(null);
    const g = normalisePrefab('lamp', { ...lamp, geometry: p => ({ min: [-0.4, 0, -0.4], max: [0.4, p.height, 0.4], mount: 'floor' }) }).geometry({ height: 2 });
    expect(g).toEqual({ min: [-0.4, 0, -0.4], max: [0.4, 2, 0.4], mount: 'floor', front: '+z', round: false });
    expect(() => normalisePrefab('lamp', { ...lamp, geometry: [1] })).toThrow(/"geometry" must be a function/);
    expect(() => normalisePrefab('lamp', { ...lamp, geometry: () => ({ min: [0, 0, 0], max: [1, 1, 1], mount: 'shelf' }) })).toThrow(/"geometry" must return/);
    expect(() => normalisePrefab('lamp', { ...lamp, geometry: () => ({ min: [1, 0, 0], max: [0, 1, 1], mount: 'floor' }) })).toThrow(/min ≤ max/);
  });

  it('keeps the presentation fields and `requires` when they are well formed', () => {
    const m = normalisePrefab('lamp', { ...lamp, title: 'Floor lamp', blurb: 'a lamp on a pole', glyph: '⚲', requires: '^1.0.0' });
    expect([m.title, m.blurb, m.glyph, m.requires]).toEqual(['Floor lamp', 'a lamp on a pole', '⚲', '^1.0.0']);
    expect(normalisePrefab('lamp', lamp).title).toBeUndefined();
  });

  it.each([
    ['Lamp', lamp, /not a valid type name/],
    ['lamp', { ...lamp, title: '' }, /"title" must be a non-empty string/],
    ['lamp', { ...lamp, blurb: 3 }, /"blurb" must be a non-empty string/],
    ['lamp', { ...lamp, requires: ['^1'] }, /"requires" must be a non-empty string/],
    ['lamp', { ...lamp, glyph: 'lamp' }, /"glyph" must be one or two characters/],
    ['lamp', { ...lamp, glyph: '' }, /"glyph" must be one or two characters/],
    ['lamp', { ...lamp, schema: z.strictObject({ height: z.number() }) }, /defaults do not validate/],
    ['lamp', { ...lamp, schema: {} }, /"schema" must be a zod schema/],
    ['lamp', { ...lamp, placement: { focus: [0, 0, 0] } }, /"placement" must be a function/],
    ['lamp', { ...lamp, placement: () => ({ focus: [0, NaN, 0], markerOffset: [0, 0, 0], cameraDistance: 1 }) }, /finite numbers/],
    ['lamp', { ...lamp, media: 'src' }, /"media" must be a list/],
    ['lamp', { ...lamp, hotspots: () => [1] }, /"hotspots" must give a list of names/],
  ])('rejects bad meta (%s)', (type, meta, re) => {
    expect(() => normalisePrefab(type, meta)).toThrow(re);
  });

  it('createRegistry lays a scene\'s types over the built-ins without touching them', () => {
    const reg = createRegistry({ lamp: normalisePrefab('lamp', lamp) });
    expect(reg.types()).toEqual([...PREFAB_TYPES, 'lamp']);
    expect(reg.has('lamp')).toBe(true);
    expect(reg.get('lamp').props).toEqual({ height: 1.8 });
    expect(reg.get('door')).toBe(BUILTIN.door);
    expect(Object.keys(reg.extra)).toEqual(['lamp']);
    expect(BUILTIN_REGISTRY.has('lamp')).toBe(false);
    expect(Object.isFrozen(reg)).toBe(true);
  });
});
