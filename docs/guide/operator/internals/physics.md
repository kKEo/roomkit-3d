# Physics: a walking body

A visitor's body that walks on the floor, jumps and is stopped by walls and objects is computed behind one small interface, so the code that computes it can be replaced. This page describes that interface, the solids it is given, and the built-in engine.

> The viewer uses it in a scene with [`camera.walk`](../reference/scene-json.md#walking): taking the camera by hand puts the visitor on their feet ([Navigation and the camera](camera.md#on-foot)). Every other scene is flown in, and loads no engine.

## The parts

| Part | File | What it is |
| --- | --- | --- |
| The seam | `src/physics/engine.js` | The contract, `walkSettings`, and `loadEngine` / `registerEngine` |
| The built-in engine | `src/physics/builtin.js` | Plain JavaScript, no dependencies, runs in Node |
| The solids | `src/lib/solids.js` | `sceneSolids(scene, pois)`: everything solid in a scene, in one form |
| The walker | `src/physics/walker.js` | What the camera rig holds: builds the world from a scene, sets the body down, turns keys and the stick into input |
| What is stood on | `src/physics/standing.js` | The key of the object under the visitor's feet, for objects to ask (`useStandingOn` in the scene SDK) |
| The walk map | `src/lib/walkMap.js` | Where a body can stand in a room and what it reaches on foot |
| The contract tests | `test/physics.contract.js` | What every engine has to do, run once per engine |

Nothing outside `src/physics/` may import an engine's module. Callers go through `loadEngine`; the viewer goes through `createWalker` on top of it.

## The contract

```js
const engine = await loadEngine('builtin');
const world = engine.createWorld({ footprint, height, solids, isMet });
const body = world.createBody({ position: { x: 0, y: 0, z: 0 }, settings: walkSettings({ eye: 1.6 }) });
world.step(body, { x: 0, z: -1, run: false, jump: false }, seconds); // once per frame
```

- `loadEngine` is always asynchronous, because an engine may have to download and start up. An engine is loaded on first use, so a scene never pays for one it does not name.
- `input.x` and `input.z` are the wished direction on the floor, in world space, with a length up to 1.
- The caller reads the body and never writes it: `position` (the feet), `velocity`, `grounded`, `on` (the solid under the feet, or `null`) and `view` (the position to draw, smoothed between the engine's steps). `world.place(body, position)` moves it by hand.
- `isMet(condition)` answers whether a condition on the shared state holds. The engine asks on every step, so a door that opens stops being solid at once.

## Solids

`sceneSolids` returns upright prisms: `{ kind, poly, y0, y1, while? }`. `poly` is a convex outline on the floor, and `y0` to `y1` the heights it fills.

| `kind` | From | Notes |
| --- | --- | --- |
| `pillar` | `room.pillars` | The 1.5 m base block, floor to ceiling |
| `wall` | `room.walls` | One per solid piece; the piece over a doorway starts at the doorway's height |
| `doorway` | a doorway with a `lock` | Has `while`: solid until the lock's condition holds |
| `object` | every placed object whose type declares `geometry` | Also carries `key`, `type` and `name`. A type's `solids` take the place of its one box; an object with `"solid": false` is left out, and one with a condition carries it as `while` |

The room's outline and ceiling are not in the list. A world takes them as `footprint` and `height`.

What a solid does to a body follows from its heights alone:

| The solid | The body |
| --- | --- |
| overlaps the body above its step height | is stopped and slides along it |
| has its top within the step height | walks onto it |
| starts above the head | passes under it |

## The walk map

`walkMap({ footprint, solids }, settings)` lays a grid over the floor, with cells two thirds of the body's radius, and marks each cell where a body can stand: clear of the outline and of every solid that would stop it. A solid with a condition counts as gone, so the map answers "with every lock open".

| Call | Gives |
| --- | --- |
| `map.free(x, z)` | whether a body can stand there |
| `map.nearestFree(x, z)` | that spot when it is free, else the middle of the nearest free cell |
| `map.reach(x, z)` | everything that can be walked to from there: `{ area, has(x, z) }` |
| `map.area` | square metres of floor to stand on |

The scene checks use it to find a stop that cannot be walked to (`src/lint/walk.js`). The viewer uses `nearestFree` to set a visitor down on free floor.

## Settings

`walkSettings` turns what a scene will write into sizes and speeds. Only `eye` sets the scale; each other value keeps its proportion to it unless given.

| Setting | At `eye: 1.6` | Meaning |
| --- | --- | --- |
| `radius` | 0.3 m | of the body, seen from above |
| `height` | 1.7 m | feet to the top of the head |
| `speed`, `run` | 4 and 7 m/s | walking and running |
| `step` | 0.3 m | the highest edge walked onto without a jump |
| `jumpHeight` | 0.84 m | how high the feet get |
| `jumpTime` | 0.61 s | time in the air on flat ground |

The settings say what a visitor would notice. Gravity and the like are the engine's own business, which is what lets another engine take the same scene files.

## The built-in engine

The body is an upright cylinder moved by rules, not forces. A frame is cut into steps of 1/120 s, and the time left over is carried to the next frame, so a slow frame cannot carry the body through a wall. One step:

1. Ease the speed over the floor towards the wished direction (quickly on the ground, slowly in the air).
2. Start a jump if one was asked for and the body is grounded; otherwise let gravity pull.
3. Move sideways, then push the body out of the room's outline and of every solid it overlaps, in up to four passes.
4. Find the highest top under the feet. Land on it, stay on it when walking off a low edge, or keep falling. A head that meets the ceiling or the underside of a solid stops rising.

In the air only an edge up to 5 cm is stepped onto, so a jump has to clear what it lands on.

## Adding an engine

1. Write a module that exports the engine: `{ name, createWorld, ready? }`.
2. Register it: `registerEngine('name', () => import('./name.js'))`.
3. Add a test file that calls `physicsContract('name')`, as `test/physics.builtin.test.js` does.

The contract tests allow for engines that differ in how a move feels (they check a jump's height within 10 %), not in what a move does.
