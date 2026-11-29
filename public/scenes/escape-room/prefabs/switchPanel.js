/**
 * Switch panel: a row of lamps over a row of switches, on a wall. Each switch flips the lamps its `wiring` row
 * names (lamp numbers from 0), for everyone in the event; when every lamp is lit it writes `<key>:solved` = true,
 * which stays until a `reset`. Switch i is the shared key `<key>:s<i>` (true when flipped).
 * Origin = on the wall surface, at the floor; it faces +Z (into the room); metres.
 */
const D = 0.12, GAP = 0.55;

export function meta({ z }) {
  return {
    schema: z.strictObject({
      key: z.string().min(1).max(60).default('lamps').describe('shared key prefix: switches are <key>:s0…, solved is <key>:solved'),
      wiring: z.array(z.array(z.number().int().min(0).max(5)).min(1)).min(1).max(6).default([[0, 1], [1, 2], [2]]).describe('for each switch, the lamps it flips'),
      lamps: z.number().int().min(1).max(6).default(3).describe('how many lamps'),
    }),
    title: 'Switch panel',
    blurb: 'lamps over switches on a wall; each switch flips some lamps',
    glyph: '⊞',
    hotspots: [],
    keys: p => ({ writes: [`${p.key}:solved`, ...p.wiring.map((_, i) => `${p.key}:s${i}`)] }),
    geometry: p => { const w = Math.max(p.lamps, p.wiring.length) * GAP + 0.4; return { min: [-w / 2, 0.9, 0], max: [w / 2, 2.6, D + 0.24], mount: 'wall' }; },
    placement: () => ({ focus: [0, 1.75, 0], cameraDistance: 3.6, cameraHeight: 1.7, markerOffset: [0, 3.2, 0.3] }),
  };
}

export function component({ h, Solid, useSharedMany, useShared, setShared, useEffect }) {
  return function SwitchPanel({ props }) {
    const { key, wiring, lamps } = props;
    const ids = wiring.map((_, i) => `${key}:s${i}`);
    const flipped = useSharedMany(ids, false).map(v => v === true);
    const lit = Array.from({ length: lamps }, (_, l) => wiring.reduce((on, row, i) => (flipped[i] && row.includes(l) ? !on : on), false));
    const [solved] = useShared(`${key}:solved`, false);
    const all = lit.every(Boolean);
    useEffect(() => { if (all && solved !== true) setShared(`${key}:solved`, true); }, [all, solved, key]);
    const w = Math.max(lamps, wiring.length) * GAP + 0.4;
    const xs = n => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * GAP);
    return h('group', null,
      h(Solid, { name: 'board', args: [w, 1.7, D], position: [0, 1.75, D / 2], line: solved ? 'glow' : 'thick' }),
      ...xs(lamps).map((x, l) => h(Solid, { key: `l${l}`, name: `lamp ${l + 1}`, shape: 'sphere', args: [0.13, 10, 8], position: [x, 2.25, D + 0.1], fill: lit[l] ? 'main' : 'fine', line: lit[l] ? 'glow' : 'mid' })),
      ...xs(wiring.length).map((x, i) => h(Solid, {
        key: `s${i}`, name: `switch ${i + 1}`, args: [0.16, 0.36, 0.1], position: [x, 1.3, D + 0.05], rotation: [flipped[i] ? -0.5 : 0.5, 0, 0], line: flipped[i] ? 'glow' : 'thick',
        onClick: e => { e.stopPropagation(); if (e.delta < 8) setShared(ids[i], !flipped[i]); },
        onPointerOver: e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; },
        onPointerOut: () => { document.body.style.cursor = ''; },
      })),
    );
  };
}
