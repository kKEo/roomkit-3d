import { bounds, containsPoint, distToSegment } from './footprint.js';

/**
 * Where a walking body can stand in a room, and what it can reach on foot: a grid over the floor, worked out from
 * the room's outline and its solids (`sceneSolids`, src/lib/solids.js) alone. Pure maths, so it runs in Node: the
 * scene checks use it (src/lint/walk.js), and the viewer to put a body on free floor.
 *
 * A cell is free when a body standing at its middle touches neither the outline nor a solid that would stop it:
 * one that overlaps the body above its step height. A solid with a condition (`while`) counts as gone, so the
 * map answers "with every lock open". Cells are two thirds of the body's radius, so a gap the body fits through
 * is never missed by much; a gap within a cell's width of the body's own may read either way.
 */
export function walkMap({ footprint, solids = [] }, settings) {
  const { radius, step, height } = settings, cell = (radius * 2) / 3;
  const b = bounds(footprint), nx = Math.max(1, Math.ceil(b.width / cell)), nz = Math.max(1, Math.ceil(b.depth / cell));
  const x0 = b.minX, z0 = b.minZ;
  const inTheWay = solids.filter(s => !s.while && s.y1 > step + 1e-9 && s.y0 < height - 1e-9);
  const off = (x, z, poly) => {
    if (containsPoint(poly, x, z)) return 0;
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSegment(x, z, poly[i], poly[(i + 1) % poly.length]));
    return d;
  };
  const stands = (x, z) => {
    if (!containsPoint(footprint, x, z)) return false;
    for (let i = 0; i < footprint.length; i++) if (distToSegment(x, z, footprint[i], footprint[(i + 1) % footprint.length]) < radius) return false;
    return inTheWay.every(s => off(x, z, s.poly) >= radius);
  };
  const free = new Uint8Array(nx * nz);
  let count = 0;
  const cx = i => x0 + (i + 0.5) * cell, cz = j => z0 + (j + 0.5) * cell;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (stands(cx(i), cz(j))) { free[j * nx + i] = 1; count++; }
  const index = (x, z) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };

  return {
    cell,
    /** Square metres of floor a body can stand on. */
    area: count * cell * cell,
    /** Whether a body can stand at [x, z]. */
    free: (x, z) => { const k = index(x, z); return k >= 0 && free[k] === 1; },
    /** [x, z] itself when a body can stand there, else the middle of the nearest free cell: `{ x, z, distance }`; null in a room with no free floor. */
    nearestFree(x, z) {
      const here = index(x, z);
      if (here >= 0 && free[here]) return { x, z, distance: 0 };
      let best = null;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          if (!free[j * nx + i]) continue;
          const d = Math.hypot(cx(i) - x, cz(j) - z);
          if (!best || d < best.distance) best = { x: cx(i), z: cz(j), distance: d };
        }
      }
      return best;
    },
    /** Everything that can be walked to from [x, z] (a free spot): `{ area, has(x, z) }`. */
    reach(x, z) {
      const seen = new Uint8Array(nx * nz), start = index(x, z);
      let n = 0;
      if (start >= 0 && free[start]) {
        const todo = [start];
        seen[start] = 1;
        while (todo.length) {
          const k = todo.pop(), i = k % nx, j = (k - i) / nx;
          n++;
          for (const [a, c] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
            if (a < 0 || c < 0 || a >= nx || c >= nz) continue;
            const m = c * nx + a;
            if (free[m] && !seen[m]) { seen[m] = 1; todo.push(m); }
          }
        }
      }
      return { area: n * cell * cell, has: (px, pz) => { const k = index(px, pz); return k >= 0 && seen[k] === 1; } };
    },
  };
}
