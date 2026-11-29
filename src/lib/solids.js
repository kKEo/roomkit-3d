import * as THREE from 'three';
import { objectMatrix } from './math.js';
import { interiorWalls, wallPieces } from './walls.js';

/**
 * What stands in a room, as shapes: each placed object's box from its prefab's `geometry()`
 * (src/prefabs/registry.js), and `sceneSolids`, the one list of everything a walking body can bump into or stand
 * on. Worked out from the config alone (no renderer); three.js maths only, so it runs in Node. The scene checks
 * (src/lint/geometry.js) and the physics engines (src/physics/) read the same shapes. Floor plans are [x, z].
 */

/** Half the side of a pillar's base block (src/scene/Room.jsx). */
export const PILLAR_HALF = 0.75;

/** Every placed object with where it is written: `{ key, file, path, owner, obj }`; `owner` is the POI id, null for decor. */
export function sceneObjects(scene, pois) {
  return [
    ...scene.decor.map((obj, i) => ({ key: `decor:${i}`, file: `${scene.name}/scene.json`, path: `decor.${i}`, owner: null, obj })),
    ...pois.flatMap(p => p.objects.map((obj, i) => ({ key: `${p.id}:${i}`, file: `${scene.name}/${p.file}`, path: `objects.${i}`, owner: p.id, obj }))),
  ];
}

const scale3 = s => (Array.isArray(s) ? s : [s, s, s]);

/**
 * The object's box in the room, or null when its prefab declares no geometry for these props:
 * `{ poly, centre, origin, y0, y1, mount, front, round, radius, tilted, local, inverse }`.
 * `poly` is the floor outline (a 16-gon for a round object), `front` the unit [x, z] direction it faces,
 * `tilted` true when it is rotated about x or z, in which case the outline is not meaningful.
 */
export function objectBox(obj, registry) {
  let g;
  try { g = registry.get(obj.type)?.geometry?.(obj.props); } catch { g = null; }
  return g ? placedBox(obj, g) : null;
}

/** A local box `{ min, max, mount?, front?, round? }` of an object, placed in the room: what `objectBox` returns. */
export function placedBox(obj, g) {
  const m = objectMatrix(obj), s = scale3(obj.scale);
  const at = (x, z) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); return [v.x, v.z]; };
  const centre = at((g.min[0] + g.max[0]) / 2, (g.min[2] + g.max[2]) / 2);
  const radius = ((g.max[0] - g.min[0]) / 2) * Math.max(s[0], s[2]);
  const poly = g.round
    ? Array.from({ length: 16 }, (_, i) => [centre[0] + Math.cos((i / 16) * Math.PI * 2) * radius, centre[1] + Math.sin((i / 16) * Math.PI * 2) * radius])
    : [at(g.min[0], g.min[2]), at(g.max[0], g.min[2]), at(g.max[0], g.max[2]), at(g.min[0], g.max[2])];
  const f = new THREE.Vector3(0, 0, g.front === '-z' ? -1 : 1).transformDirection(m);
  const fl = Math.hypot(f.x, f.z) || 1;
  return {
    poly, centre, radius, round: g.round, mount: g.mount, local: g,
    origin: [obj.position[0], obj.position[2]],
    y0: obj.position[1] + g.min[1] * s[1], y1: obj.position[1] + g.max[1] * s[1],
    front: [f.x / fl, f.z / fl],
    tilted: Math.abs(obj.rotation[0]) > 0.01 || Math.abs(obj.rotation[2]) > 0.01,
    inverse: m.clone().invert(),
  };
}

/** The square base of a pillar as an outline. */
export const pillarPoly = ([x, z]) => [[x - PILLAR_HALF, z - PILLAR_HALF], [x + PILLAR_HALF, z - PILLAR_HALF], [x + PILLAR_HALF, z + PILLAR_HALF], [x - PILLAR_HALF, z + PILLAR_HALF]];

/**
 * Everything solid in a scene, in the one form every physics engine is given (src/physics/engine.js):
 * `{ kind, poly, y0, y1, while?, key?, type?, name? }`. `poly` is a convex floor outline, `y0`..`y1` the heights
 * it fills, so a solid is an upright prism. `while` is a condition (src/lib/condition.js): the solid is there only
 * while it holds; without it the solid is always there. `kind` is 'pillar', 'wall', 'doorway' (a locked doorway,
 * solid until its lock opens) or 'object'. The room's outline and its ceiling are not in the list: a world takes
 * them as `footprint` and `height`. `scene.room` has its footprint filled in (`withFootprint`), as a built scene's has.
 * An object without geometry, or tilted so that its outline means nothing, is left out. So is one whose `solid`
 * is false; an object's `solid` condition, or a type's `solids` (src/prefabs/registry.js), says when it is there.
 */
export function sceneSolids(scene, pois = []) {
  const room = scene.room, solids = [];
  for (const c of room.pillars ?? []) solids.push({ kind: 'pillar', poly: pillarPoly(c), y0: 0, y1: room.height });
  for (const p of wallPieces(room)) solids.push({ kind: 'wall', poly: p.poly, y0: p.y0, y1: p.y1 });
  for (const w of interiorWalls(room)) {
    for (const o of w.openings) {
      if (!o.lock) continue;
      const t = w.thickness / 2, n = [-w.dir[1] * t, w.dir[0] * t];
      const a = [w.a[0] + w.dir[0] * o.from, w.a[1] + w.dir[1] * o.from], b = [w.a[0] + w.dir[0] * o.to, w.a[1] + w.dir[1] * o.to];
      const { message: _message, ...cond } = o.lock;
      solids.push({
        kind: 'doorway', y0: 0, y1: o.height, while: { ...cond, not: !cond.not },
        poly: [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]],
      });
    }
  }
  for (const e of sceneObjects({ decor: [], ...scene }, pois)) {
    for (const part of objectSolids(e.obj, scene.registry)) solids.push({ kind: 'object', key: e.key, type: e.obj.type, name: e.obj.name, ...part });
  }
  return solids;
}

/**
 * The solid parts of one placed object: `[{ poly, y0, y1, while? }]`. Its type's `solids` when it declares them,
 * else its `geometry` box; nothing when the object says `"solid": false` or is tilted. An object's own `solid`
 * condition takes the place of whatever its type says.
 */
export function objectSolids(obj, registry) {
  if (obj.solid === false) return [];
  const meta = registry.get(obj.type);
  let local;
  try { local = meta?.solids ? meta.solids(obj.props) : [meta?.geometry?.(obj.props)].filter(Boolean); } catch { local = []; }
  const out = [];
  for (const g of local) {
    const box = placedBox(obj, g);
    if (box.tilted) continue;
    const cond = obj.solid ?? g.while;
    out.push({ poly: box.poly, y0: box.y0, y1: box.y1, ...(cond ? { while: cond } : {}) });
  }
  return out;
}
