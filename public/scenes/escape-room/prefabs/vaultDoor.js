/**
 * Vault door: stands in a locked doorway and shows its lock. It folds open while `opens` holds, the same
 * condition the doorway's `lock` waits for ({ shared: { key: value }, held: [key], not }), so what visitors see
 * and where the camera may fly agree. Origin = the floor under its middle; it faces +Z; metres.
 */
const D = 0.24;

export function meta({ z }) {
  return {
    schema: z.strictObject({
      width: z.number().min(0.8).max(3).default(1.4).describe('metres across: the doorway it fills'),
      height: z.number().min(1.8).max(4).default(2.4).describe('metres tall: the doorway\'s height'),
      opens: z.strictObject({ shared: z.record(z.string(), z.any()).optional(), held: z.array(z.string()).optional(), not: z.boolean().optional() }).default({ not: true }).describe('the condition that opens it, as the doorway\'s lock'),
    }),
    title: 'Vault door',
    blurb: 'a door for a locked doorway; it folds open when the lock opens',
    glyph: '▮',
    hotspots: [],
    geometry: p => ({ min: [-p.width / 2, 0, -D / 2], max: [p.width / 2, p.height, D / 2], mount: 'floor' }),
    // on foot the door is in the way only until it opens
    solids: p => [{ min: [-p.width / 2, 0, -D / 2], max: [p.width / 2, p.height, D / 2], while: { ...p.opens, not: !p.opens.not } }],
    placement: p => ({ focus: [0, p.height / 2, 0], cameraDistance: 5, cameraHeight: 1.7, markerOffset: [0, p.height + 0.5, 0] }),
  };
}

export function component({ h, Solid, useCondition, useRef, useFrame, reducedMotion }) {
  return function VaultDoor({ props }) {
    const { width, height, opens } = props;
    const open = useCondition(opens);
    const leaf = useRef();
    const f = useRef(open ? 1 : 0);
    // it folds into a strip at its west edge, so it never leaves its declared box
    useFrame((_, dt) => {
      const g = leaf.current;
      if (!g || reducedMotion) return;
      f.current += ((open ? 1 : 0) - f.current) * Math.min(1, dt * 3);
      g.scale.x = 1 - 0.92 * f.current;
      g.position.x = -width / 2 * 0.92 * f.current;
    });
    const still = reducedMotion ? { scale: [open ? 0.08 : 1, 1, 1], position: [open ? -width / 2 * 0.92 : 0, 0, 0] } : {};
    return h('group', null,
      h('group', { ref: leaf, ...still },
        h(Solid, { name: 'leaf', args: [width, height - 0.15, D * 0.8], position: [0, (height - 0.15) / 2, 0], line: open ? 'glow' : 'thick' })),
      h(Solid, { name: 'lintel', args: [width, 0.15, D], position: [0, height - 0.075, 0], fill: 'fine', line: 'mid' }),
    );
  };
}
