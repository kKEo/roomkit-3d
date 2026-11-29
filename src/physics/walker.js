import { sceneSolids } from '../lib/solids.js';
import { walkMap } from '../lib/walkMap.js';
import { walkSettings } from './engine.js';

/**
 * A visitor on foot in a scene: what the camera rig holds while the visitor walks (src/scene/CameraRig.jsx).
 * It builds the engine's world from the scene (`camera.walk`, the room, the solids), sets a body down on free
 * floor, and turns each frame's input into where the eyes are. No three.js and no React, so it runs in Node.
 */

/** How far (m, at a person's size) a stick must be pushed, of 1, before the body runs. */
export const RUN_AT = 0.85;

/**
 * The touch stick's value from where the finger is: `dx`, `dy` are pixels from the stick's middle (y grows down the
 * page), `radius` how far the knob travels. Gives `{ x, y }`, each −1…1 with y forward, never longer than 1.
 */
export function stickValue(dx, dy, radius) {
  const len = Math.hypot(dx, dy), k = len > radius ? 1 / len : 1 / radius;
  return { x: dx * k, y: -dy * k };
}

/**
 * What the keys and the stick ask of the body, in the room's directions: `{ x, z, run, jump }` for an engine's
 * `step`. `yaw` is the gaze's (0 looks along +z, a quarter turn along +x), as the rig keeps it. `keys` holds the
 * key codes held down (W A S D), `stick` is the touch stick `{ x, y }`, each −1…1 with y forward.
 */
export function walkInput({ keys, stick = { x: 0, y: 0 }, yaw, run = false, jump = false }) {
  let forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + stick.y;
  let right = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x;
  const len = Math.hypot(forward, right);
  if (len > 1) { forward /= len; right /= len; }
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  // forward is [sin, cos] on the floor, right is [−cos, sin]
  return { x: forward * sin - right * cos, z: forward * cos + right * sin, run: run || Math.hypot(stick.x, stick.y) >= RUN_AT, jump };
}

/**
 * A walker for a built scene. `engine` comes from `loadEngine(scene.camera.walk.engine)`; `isMet` answers a
 * condition on the shared state (src/net/condition.js), so a door that opens lets the body through.
 *
 * - `start(eye, { settle })`: set the body down under a camera at `eye` {x, y, z}: on the nearest free floor, as
 *   high as the camera stood, so it drops onto its feet; with `settle` it stands on the floor at once. False when
 *   the room has no floor to stand on.
 * - `step(input, seconds, out)`: one frame; writes where the eyes are into `out` {x, y, z} and returns it.
 * - `body`: the engine's body (position of the feet, `grounded`, `on`); null before `start`.
 */
export function createWalker(engine, scene, pois, isMet) {
  const settings = walkSettings(scene.camera.walk);
  const solids = sceneSolids(scene, pois);
  const world = engine.createWorld({ footprint: scene.room.footprint, height: scene.room.height, solids, isMet });
  const map = walkMap({ footprint: scene.room.footprint, solids }, settings);
  const walker = {
    settings, solids, map, body: null,
    start(eye, { settle = false } = {}) {
      const at = map.nearestFree(eye.x, eye.z);
      if (!at) return false;
      const top = scene.room.height - settings.height;
      const position = { x: at.x, y: settle ? 0 : Math.min(top, Math.max(0, eye.y - settings.eye)), z: at.z };
      if (walker.body) world.place(walker.body, position);
      else walker.body = world.createBody({ position, settings });
      return true;
    },
    step(input, seconds, out = {}) {
      const b = walker.body;
      world.step(b, input, seconds);
      out.x = b.view.x; out.y = b.view.y + settings.eye; out.z = b.view.z;
      return out;
    },
    dispose() { world.dispose(); walker.body = null; },
  };
  return walker;
}
