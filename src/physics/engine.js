/**
 * The seam between the app and whatever moves a visitor's body. The viewer, the network and the scene SDK talk
 * only to what this file describes; an engine is one module behind it. The built-in engine (./builtin.js) is plain
 * JavaScript. Another (a WebAssembly engine, say) is added with `registerEngine` and passes the same tests
 * (test/physics.contract.js); nothing else changes.
 *
 * The contract:
 *
 *   engine = await loadEngine(name)            // may download and start up, so always async
 *   world  = engine.createWorld({ footprint, height, solids, isMet })
 *   body   = world.createBody({ position: { x, y, z }, settings })
 *   world.step(body, input, seconds)           // one frame; the engine cuts it into steps as it sees fit
 *   world.dispose()
 *
 * - `footprint` is the room's outline [[x, z], …], `height` its ceiling; the floor is y = 0.
 * - `solids` are upright prisms `{ poly, y0, y1, while? }` (`sceneSolids`, src/lib/solids.js). A solid with
 *   `while` is there only while `isMet(solid.while)` is true; the engine asks again on every step.
 * - `settings` come from `walkSettings`: sizes and speeds in metres and seconds, never an engine's own constants.
 * - `input` is `{ x, z, run, jump }`: the wished direction on the floor in world space (length up to 1),
 *   whether to run, and whether a jump is asked for in this frame.
 * - `body` is read, never written, by the caller: `position` (the feet, {x, y, z}), `velocity`, `grounded`,
 *   `on` (the solid the feet rest on, null on the floor or in the air), `view` (the position to draw, smoothed
 *   between the engine's steps) and `settings`. `world.place(body, { x, y, z })` moves it by hand.
 *
 * Beyond the contract, an engine may have **items**: loose things under gravity that a walking body pushes. Such a
 * world also has `createItem`, `own`, `moveItem`, `advance(seconds)` and `items`, and a body says which item it is
 * up against in `touched` (see ./rapier.js, the only engine with them). The viewer does not use them yet.
 */

/** The eye height (m) everything else is in proportion to. */
export const HUMAN_EYE = 1.6;

/**
 * A walker's sizes and speeds from what a scene writes (`camera.walk`): `eye` sets the scale, and every other
 * value keeps its proportion to it unless written out. All of them are what a visitor would notice
 * (how tall, how fast, how high a jump), so they mean the same to every engine.
 */
export function walkSettings({ eye = HUMAN_EYE, radius, height, speed, run, step, jumpHeight, jumpTime } = {}) {
  const k = eye / HUMAN_EYE;
  const s = {
    eye,
    radius: radius ?? 0.3 * k, // of the body, seen from above
    height: height ?? 1.7 * k, // feet to the top of the head
    speed: speed ?? 4 * k, // walking, m/s
    step: step ?? 0.3 * k, // the highest edge walked onto without a jump
    jumpHeight: jumpHeight ?? 0.84 * k, // how high the feet get
    jumpTime: jumpTime ?? 0.61, // seconds in the air on flat ground
  };
  s.run = run ?? s.speed * 1.75;
  return s;
}

const loaders = new Map([
  ['builtin', () => import('./builtin.js')],
  ['rapier', () => import('./rapier.js')], // WebAssembly, in a file of its own: fetched only by a scene that asks for it
]);

/** The names `loadEngine` takes. */
export const engineNames = () => [...loaders.keys()];

/** Adds an engine: `load` returns (a promise of) a module whose `default` or `engine` export is the engine. */
export function registerEngine(name, load) {
  loaders.set(name, load);
}

/** The engine of that name, loaded on first use. */
export async function loadEngine(name = 'builtin') {
  const load = loaders.get(name);
  if (!load) throw new Error(`unknown physics engine "${name}" (known: ${engineNames().join(', ')})`);
  const mod = await load();
  const engine = mod.default ?? mod.engine ?? mod;
  await engine.ready?.();
  return engine;
}
