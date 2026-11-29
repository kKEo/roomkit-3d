/**
 * Combination lock: a post with one dial per digit of `code`. A click turns a dial one step (0–9), for everyone
 * in the event. When the dials read the code it writes `<key>:open` = true, which stays true (a lock that opened
 * does not shut again) until a `reset` clears the keys. Dials are `<key>:0`, `<key>:1`, …
 * Origin = the floor under its middle; it faces +Z; metres.
 */
const W = 0.9, H = 1.3, D = 0.3, R = 0.12;

export function meta({ z }) {
  return {
    schema: z.strictObject({
      key: z.string().min(1).max(60).default('lock').describe('shared key prefix: dials are <key>:0…, opened is <key>:open'),
      code: z.string().regex(/^[0-9]{1,4}$/).default('123').describe('the digits that open it, one dial each'),
    }),
    title: 'Combination lock',
    blurb: 'a post with clickable dials, shared by everyone in the event',
    glyph: '#',
    hotspots: [],
    keys: p => ({ writes: [`${p.key}:open`, ...Array.from(p.code, (_, i) => `${p.key}:${i}`)] }),
    geometry: () => ({ min: [-W / 2, 0, -D / 2], max: [W / 2, H + 0.32, D / 2 + 0.1], mount: 'floor' }),
    placement: () => ({ focus: [0, 1.05, 0], cameraDistance: 3.2, cameraHeight: 1.5, markerOffset: [0, H + 0.6, 0] }),
  };
}

export function component({ h, Solid, useSharedMany, useShared, setShared, useEffect }) {
  // a dial: a disc with a notch; digit d turns it d tenths of a turn
  function Dial({ id, x, digit, n }) {
    return h('group', { position: [x, 1.05, D / 2 + 0.04], rotation: [0, 0, -digit * Math.PI / 5] },
      h(Solid, {
        name: `dial ${n + 1}`, shape: 'cylinder', args: [R, R, 0.06, 10], rotation: [Math.PI / 2, 0, 0],
        onClick: e => { e.stopPropagation(); if (e.delta < 8) setShared(id, (digit + 1) % 10); },
        onPointerOver: e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; },
        onPointerOut: () => { document.body.style.cursor = ''; },
      }),
      h(Solid, { name: `dial ${n + 1} notch`, args: [0.025, 0.08, 0.03], position: [0, R - 0.04, 0.04], fill: 'fine', line: 'glow' }));
  }
  return function ComboLock({ props }) {
    const { key, code } = props;
    const ids = Array.from(code, (_, i) => `${key}:${i}`);
    const digits = useSharedMany(ids, 0).map(d => (Number(d) || 0) % 10);
    const [open] = useShared(`${key}:open`, false);
    const solved = digits.join('') === code;
    useEffect(() => { if (solved && open !== true) setShared(`${key}:open`, true); }, [solved, open, key]);
    const step = W / (code.length + 1);
    return h('group', null,
      h(Solid, { name: 'post', args: [W, H, D], position: [0, H / 2, 0], line: open ? 'glow' : 'thick' }),
      h(Solid, { name: 'shackle', shape: 'torus', args: [0.16, 0.035, 6, 12, Math.PI], position: [0, H + (open ? 0.12 : 0), 0], fill: 'fine', line: open ? 'glow' : 'mid' }),
      ...ids.map((id, i) => h(Dial, { key: id, id, n: i, digit: digits[i], x: -W / 2 + step * (i + 1) })),
    );
  };
}
