# Physics: a walking body

A visitor's body that walks on the floor, jumps and is stopped by walls and objects is computed behind one small interface, so the code that computes it can be replaced. This page describes that interface, the solids it is given, and the two engines behind it: the built-in one and Rapier.

> The viewer uses it in a scene with [`camera.walk`](../reference/scene-json.md#walking): taking the camera by hand puts the visitor on their feet ([Navigation and the camera](camera.md#on-foot)). Every other scene is flown in, and loads no engine.

## The parts

| Part | File | What it is |
| --- | --- | --- |
| The seam | `src/physics/engine.js` | The contract, `walkSettings`, and `loadEngine` / `registerEngine` |
| The built-in engine | `src/physics/builtin.js` | Plain JavaScript, no dependencies, runs in Node |
| The Rapier engine | `src/physics/rapier.js` | [Rapier](https://rapier.rs), a rigid-body engine in WebAssembly, behind the same contract; the only one with loose items |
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

## The Rapier engine

A scene asks for it with `"camera": { "walk": { "engine": "rapier" } }`. It walks like the built-in engine: it passes the same 21 contract tests, unchanged, and the walkabout scene plays alike under both in a browser. Nothing a visitor sees says which engine runs.

It costs a download. Rapier is built into a file of its own (`rapier-….js`, 4.3 MB, 1.7 MB gzipped, the WebAssembly inlined), fetched only by a scene that names it. The built-in engine is 1.7 kB gzipped. Choose Rapier for what only it can do, which today is [items](#items-experimental).

How it meets the contract:

| The contract asks | What the module does |
| --- | --- |
| The room's outline, floor and ceiling | A floor box, a ceiling box, and a wall box outside each edge of the outline |
| Solids as upright prisms | The convex hull of each prism, as a fixed collider |
| A solid with a condition | The collider is switched off and on when `isMet` changes |
| The body stops its own radius short of a wall | Rapier's character controller keeps a 1 cm gap, so the cylinder is made 1 cm smaller all round |
| The feet exactly on a surface | The height comes from the solid stood on, not from the controller, which rests the gap above it |
| The same result at any frame rate | Steps of 1/120 s with the leftover carried, as in the built-in engine |
| Visitors pass through each other | Bodies are in a collision group of their own |

Three things Rapier does that the module works round:

- A new or switched collider is found only after the world has taken a step. The module takes one of next to no length when something changed. A step of exactly zero seconds leaves Rapier's lookups empty the second time it is taken.
- A body that stands still is slid by about a ten-millionth of a metre a step. The module ignores sideways movement that was not asked for.
- The controller does not report what the body already rests against. To say which item a body is up against, the module asks what a slightly wider body would overlap.

## Items (experimental)

A world of the Rapier engine can hold loose boxes under gravity that a walking body pushes. **The viewer does not use them yet**: no scene key makes an object pushable, and nothing draws a moved item. They exist so the cost of pushable objects could be measured (`docs/research/player-physics.md` in the repository, Phase 6).

```js
const crate = world.createItem({ key: 'crate', size: [0.8, 0.8, 0.8], position: { x: 0, y: 0, z: 2 }, mass: 20 });
world.step(body, input, seconds);   // the body, as before
world.advance(seconds);             // the items
crate.position; crate.rotation; crate.moving; body.touched === crate;
```

- An item slides and turns but stays upright. A 20 kg crate left free to tip was rolled over by a walker and climbed 0.6 m up a wall in a corner.
- `world.own(item, false)` makes the item follow `world.moveItem(item, { position, rotation })` instead of the world's forces. It still stops a body. This is the copy of an item that someone else's page moves.
- `body.touched` is the item the body is up against after a step, or `null`.
- A walker pushing a 20 kg crate moves at about 2.7 m a second instead of 4.

These are not part of the contract: the built-in engine has none of them, and `physicsContract` does not ask for them. `test/physics.rapier.test.js` covers them.

`node tools/loadtest/push.js` runs two visitors and one crate against a sync server, and prints what the crate costs on the wire and how far apart the two copies are ([The sync server](../deploy/sync-server.md)).

## Adding an engine

1. Write a module that exports the engine: `{ name, createWorld, ready? }`. `ready` may return a promise; `loadEngine` waits for it.
2. Add it to the loaders in `src/physics/engine.js` (or call `registerEngine('name', () => import('./name.js'))`), and to the `engine` values of `camera.walk` in `src/config/schema.js`.
3. Add a test file that calls `physicsContract('name')`, as `test/physics.rapier.test.js` does.

The contract tests allow for engines that differ in how a move feels (they check a jump's height within 10 %), not in what a move does.
