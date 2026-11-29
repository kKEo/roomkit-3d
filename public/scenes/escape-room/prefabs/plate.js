/**
 * Pressure plate: down while a visitor stands on it, for everyone in the event (it holds `key`). In a scene visitors
 * walk in that means feet on the plate; in one that is flown through, a visitor at the plate's stop. When
 * every plate of its `group` is down at once it writes `<group>:done` = true, which stays until a `reset`: the
 * visitors can step off afterwards. A plate of a group of two needs two visitors.
 * Origin = the floor under its middle; it faces +Z; metres.
 */
const S = 1.4, T = 0.1;

export function meta({ z }) {
  return {
    schema: z.strictObject({
      key: z.string().min(1).max(60).default('plate').describe('the key this plate holds while someone stands on it'),
      group: z.string().min(1).max(60).default('plates').describe('the plates that must be down together; done is <group>:done'),
      others: z.array(z.string().min(1)).max(7).default([]).describe('the keys of the other plates of the group'),
    }),
    title: 'Pressure plate',
    blurb: 'a floor plate that is down while a visitor stands on it',
    glyph: '_',
    hotspots: [],
    keys: p => ({ holds: [p.key], writes: [`${p.group}:done`] }),
    geometry: () => ({ min: [-S / 2, 0, -S / 2], max: [S / 2, T, S / 2], mount: 'floor' }),
    placement: () => ({ focus: [0, 0.3, 0], cameraDistance: 4, cameraHeight: 2.4, markerOffset: [0, 1.4, 0] }),
  };
}

export function component({ h, Solid, useHeld, useCondition, useShared, setShared, useEffect, useStandingOn, useWalking }) {
  return function Plate({ props, active }) {
    const { key, group, others } = props;
    const standing = useStandingOn(), walking = useWalking();
    const down = useHeld(key, walking ? standing : active);
    const all = useCondition({ held: [key, ...others] });
    const [done] = useShared(`${group}:done`, false);
    useEffect(() => { if (all && done !== true) setShared(`${group}:done`, true); }, [all, done, group]);
    const t = down ? T * 0.35 : T;
    return h('group', null,
      h(Solid, { name: 'rim', args: [S, 0.02, S], position: [0, 0.01, 0], fill: 'fine', line: done ? 'glow' : 'mid' }),
      h(Solid, { name: 'plate', args: [S - 0.2, t, S - 0.2], position: [0, t / 2, 0], line: down || done ? 'glow' : 'thick' }),
    );
  };
}
