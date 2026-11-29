/**
 * Glyph console: a desk with one button per glyph. Pressing a button adds it to the shared sequence `<key>:seq`;
 * a press that does not continue `answer` starts the sequence again. When the sequence is the whole answer it
 * writes `<key>:solved` = true, which stays until a `reset`.
 * Origin = the floor under its middle; it faces +Z; metres.
 */
const W = 2.4, H = 1.0, D = 0.8;
const SHAPES = { diamond: ['octahedron', [0.13]], cone: ['cone', [0.12, 0.26, 10]], sphere: ['sphere', [0.13, 10, 8]], box: ['box', [0.2, 0.2, 0.2]] };

export function meta({ z }) {
  const glyph = z.enum(Object.keys(SHAPES));
  return {
    schema: z.strictObject({
      key: z.string().min(1).max(60).default('glyphs').describe('shared key prefix: the presses so far are <key>:seq, solved is <key>:solved'),
      glyphs: z.array(glyph).min(2).max(4).default(['cone', 'box', 'diamond', 'sphere']).describe('the buttons left to right'),
      answer: z.array(glyph).min(2).max(6).default(['diamond', 'cone', 'sphere', 'box']).describe('the order that solves it'),
    }),
    title: 'Glyph console',
    blurb: 'a desk of glyph buttons pressed in an order',
    glyph: '◆',
    hotspots: [],
    keys: p => ({ writes: [`${p.key}:seq`, `${p.key}:solved`] }),
    geometry: () => ({ min: [-W / 2, 0, -D / 2], max: [W / 2, H + 0.35, D / 2], mount: 'floor' }),
    placement: () => ({ focus: [0, 1.05, 0], cameraDistance: 3.6, cameraHeight: 2.1, markerOffset: [0, H + 1, 0] }),
  };
}

export function component({ h, Solid, useShared, setShared, getShared }) {
  return function GlyphConsole({ props }) {
    const { key, glyphs, answer } = props;
    const [seq] = useShared(`${key}:seq`, []);
    const [solved] = useShared(`${key}:solved`, false);
    const pressed = Array.isArray(seq) ? seq : [];
    const press = g => {
      if (getShared(`${key}:solved`, false) === true) return;
      const now = getShared(`${key}:seq`, []);
      let next = [...(Array.isArray(now) ? now : []), g];
      if (next.some((x, i) => x !== answer[i])) next = g === answer[0] ? [g] : [];
      setShared(`${key}:seq`, next);
      if (next.length === answer.length) setShared(`${key}:solved`, true);
    };
    const step = W / (glyphs.length + 1);
    return h('group', null,
      h(Solid, { name: 'desk', args: [W, H, D], position: [0, H / 2, 0], line: solved ? 'glow' : 'thick' }),
      ...glyphs.map((g, i) => {
        const [shape, args] = SHAPES[g];
        const x = -W / 2 + step * (i + 1);
        const lit = solved || pressed.includes(g);
        return h('group', { key: i, position: [x, H, 0] },
          h(Solid, { name: `${g} pad`, args: [0.34, 0.06, 0.34], position: [0, 0.03, 0], fill: 'fine', line: lit ? 'glow' : 'mid' }),
          h(Solid, {
            name: `${g} button`, shape, args, position: [0, 0.2, 0], line: lit ? 'glow' : 'thick',
            onClick: e => { e.stopPropagation(); if (e.delta < 8) press(g); },
            onPointerOver: e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; },
            onPointerOut: () => { document.body.style.cursor = ''; },
          }));
      }),
    );
  };
}
