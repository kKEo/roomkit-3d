# Player physics for Scene Rooms: research and implementation plan

## Context

Nobody walks in a room today; the camera flies. Flights between stops follow a curve (`src/lib/flight.js`) and
ignore collision. Flying by hand (`steer` in `src/scene/CameraRig.jsx`) moves a 0.3 m ball that slides along the
room's outline, pillars, interior walls and locked doorways (`src/lib/collide.js`), with no gravity, no eye height
and no body; W moves along the gaze, Q and E move up and down. Furniture is never solid: every object type declares
a box (`geometry` in its meta, `src/prefabs/registry.js`), but only the scene checks read it
(`objectBox`, `src/lint/geometry.js`). A room has one flat floor at `y = 0` and one ceiling. Avatars
(`src/scene/Avatars.jsx`) hang 0.87 m below the remote camera and float. "Standing on" a pressure plate means
"has that stop's panel open" (`useHeld('poi:<id>')` in `src/scene/Experience.jsx`), and moving by hand lets go of it.

Goal: **a body for each visitor** that walks on the floor under gravity, jumps, and is stopped by walls and
objects, and that the other visitors see doing so. Pushable items are looked at, and left for a later stage.

Method (29 November 2026): package sizes measured from npm; a throwaway prototype of the walker run in Node against
the seven shipped scenes. Every number below without a source link comes from that prototype.

## Research summary

### 1. Engine or own code

| Option | Verdict |
| --- | --- |
| **A kinematic controller in plain JS, in `src/lib/`** | **Use now.** A few kB. The world is one floor plus convex boxes, all known as data. The prototype is 120 lines, costs 1.36 µs a step in the largest scene, and is tested in Node like `collide.js`. |
| Rapier (`@dimforge/rapier3d` 0.21.0) | Not for walking. The WebAssembly file is 1,169 kB gzipped (3.08 MB raw) against 531 kB for the viewer's two main chunks. Its character controller (autostep, snap to ground) is what we need, but it brings a rigid-body world we would not use. **Keep for pushable items**, loaded only by scenes that have them. |
| cannon-es 0.20.0 | No. 75 kB gzipped, but no release since August 2022 and no character controller. |
| three-mesh-bvh 0.10.0 | No. 64 kB gzipped; it answers collision against triangle meshes, and nothing in a room is known only as a mesh. |
| Jolt (`jolt-physics` 1.1.2) | No. A second WebAssembly engine with no advantage over Rapier here. |

Rapier's standard build gives identical results only on one machine; a slower build is needed for identical results
everywhere. That does not matter for walking (each page moves only its own visitor) and does for shared items.

### 2. The controller

The body is an upright cylinder with its position at the feet. One fixed step:

1. Ease the horizontal velocity towards the wished direction times the speed (fast on the ground, slow in the air).
2. A jump sets the upward speed when grounded; gravity pulls when not.
3. Move horizontally, then push the body out of the outline and of every solid whose height range overlaps the body
   above the step height. Up to four passes, as `collide()` does.
4. Find the ground: the highest top under the feet that is no more than the step height above them, else the floor.
   Land on it, stay snapped to it when walking off a low edge, or keep falling. A head that meets the ceiling or the
   underside of a solid stops rising.

Prototype settings and results (walk 4 m/s, run 7 m/s, gravity 18 m/s², jump 5.5 m/s, step 0.3 m, body 0.3 × 1.7 m):

| Check | Result |
| --- | --- |
| Drop from 3 m | lands after 0.58 s, as free fall predicts |
| Run into the wall at x = 12 | stops at 11.700; a diagonal run slides |
| 1.4 m doorway | passes up to 0.5 m off centre; stopped when locked |
| Jump | apex 0.82 m, 0.60 s; 4.2 m when running; head stops at a 2.4 m lintel |
| Onto furniture | benches at 0.50, 0.55, 0.70 m: yes; armchair 0.90 m and console 1.35 m: no |
| Step-up | 0.30 m walked onto, 0.35 m blocks; walking off returns to the floor without falling |
| What it stands on | crossing a plate reports the plate from 0.49 s to 0.92 s only |
| Cost | 1.36 µs a step (cinema, 25 solids); 21 µs with 1,000 solids and no grid |

**The step must be fixed.** With one step per frame, a 0.2 m wall is passed at 10 m/s with 50 ms frames, and at
7 m/s with 100 ms frames. With fixed 1/120 s steps it holds in every case tried, up to 250 ms frames. (`collide()`
is safe today for the same reason: it cuts each move into pieces shorter than half the radius.) The picture blends
between the last two steps ([Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/)).

### 3. What is solid

Whether a box blocks follows from its height alone: it blocks when it overlaps the body above the step height, is
stood on when its top is within the step height, and is passed under when it starts above the head. Wall-mounted
and hanging objects need no rule of their own; the cinema's projector and every picture frame are walked under.

Two findings from the shipped scenes:

- **A door object blocks its own doorway.** With every lock open, 33.4 % of the escape room's floor is reachable on
  foot, because the vault door's box stays in the doorway after it opens. Without the door boxes it is 100 %.
  An object needs to say when it is solid: `"solid": false`, or a condition (`src/lib/condition.js`) as locks use.
- **The boxes are loose.** A desk is one box with its chair; a picture frame's box reaches 1.9 m into the room.
  Good enough to start. Later a meta may declare `solids(props)`, a list of finer boxes, used in place of `geometry`.

In the other six scenes 99.9 to 100 % of the standable floor is reachable, and all 31 stops have free floor under
their camera. The pillar's collider is its 1.5 m base block, wider than the drawn column; unchanged.

### 4. The scenes are larger than a person

Stop cameras stand 2.9 to 5.0 m high in the cinema (median 3.6 m) and about 3 m in loft, gallery and neo-room.
A desk is 2.19 m tall, a door 4.45 m, the doorways in `flat` 2.6 × 4.4 m. A body with eyes at 1.6 m looks up at a desk.

So the eye height belongs to the scene: `camera.walk.eye`, with the body height, radius, step, jump and speeds
derived from it in proportion unless written out. Scenes built for walking use human sizes; the shipped ones set a
taller body or keep flying.

### 5. How walking fits beside flights and flying

| Option | Verdict |
| --- | --- |
| **A third way to move, chosen per scene** (`camera.walk`) | **Use now.** Flights between stops stay as they are, intents included. Taking over by hand starts walking where free fly starts today. |
| Replace free fly everywhere | No. The shipped scenes are built for flying, and the editor and `shots` need it. |
| Walk between stops too | No. Flights are what makes a tour, and peers replay them from one message. |

- **Taking over.** The body starts under the camera, on the nearest free floor, and the eye eases down to eye height
  over about 0.3 s (at once with reduced motion). The inside/outside rule of `collide()` stays: outside the room
  nothing holds the camera.
- **Arriving.** Choosing a stop leaves walking, as it leaves flying today.
- **Keys.** W A S D on the floor plane (yaw only), Shift runs, Space jumps. Space is the zoom key today
  (`src/ui/useInput.js`), so while walking the zoom moves to Enter and the click. Q and E do nothing on foot.
- **Touch.** There is no on-screen movement control today. Walking needs a stick (left thumb) and a jump button;
  drag keeps looking.
- **Reduced motion.** No head bob and no landing dip; the eye follows the body without easing.

### 6. Other visitors

Each page simulates its own visitor and the server stays a relay that knows no geometry, as decided in
`realtime-sync.md`: "the server never corrects the local camera".

- **Poses.** Walking streams the eye pose on the existing channel (11 bytes, up to 15 Hz, not sent while still).
  A 0.6 s jump gives about nine samples; drawn 150 ms in the past it reads as a jump.
- **A `walk` intent kind**, with the eye height, so peers draw the avatar standing: body from the eye down to the
  feet. This is a protocol change: `intentSchema` and `PROTOCOL_VERSION` in `src/net/protocol.js`.
- **Traffic.** The budget was sized for the worst case, everyone moving: about 13 kB/s down per visitor and
  1.3 MB/s out of the server for 100. Walking makes that case common, not larger. `make bots` already measures it.
- **Visitors do not collide.** Each page sees the others 150 ms late, so two pages would disagree on who pushed
  whom. Bodies pass through each other; a soft push apart can be tried later.
- **Trust.** A changed page can still fly through walls. The docs already call puzzles "games among friends".

### 7. Standing on things

The controller knows what the feet rest on. The scene SDK gets `useStandingOn(box)`: true while this visitor's
body is on that box. A plate then calls `useHeld(key, useStandingOn(...))`, so the existing held keys carry it to
everyone with no new message. This also mends today's gap, where moving by hand releases a plate.

### 8. Pushable and throwable items

They need a rigid-body solver and one owner per item at a time, whose page computes it and streams it; the leases
on shared values (`grabShared`, `src/net/shared.js`) are that owner
([Networked Physics in VR](https://gafferongames.com/post/networked_physics_in_virtual_reality/)). This is where
Rapier earns its download. It is a separate project with its own spike: item transforms on the pose channel,
hand-over of ownership on contact, and the per-event traffic.

### 9. Scene checks and tools

- `WALK_DOORWAY`: a doorway narrower or lower than the body.
- `WALK_CUT_OFF`: a stop whose floor cannot be reached on foot from the start with every lock open (a flood fill
  over a 0.2 m grid, as the prototype did).
- `WALK_START`: no free floor under the start.
- `describe` says which objects block, which are stood on and which are passed under.

### 10. Not being tied to one engine

Decision taken with the owner (29 November 2026): start with the plain JavaScript walker, behind a seam.

- **One interface** (`src/physics/engine.js`): `loadEngine(name)` gives an engine, an engine makes a world from the
  solids, a world steps a body. The viewer, the network and the scene SDK see only the body's state.
- **Solids are data** (`sceneSolids`, `src/lib/solids.js`): upright prisms with an optional condition. Any engine
  builds its own colliders from the same list.
- **Scene keys say what a visitor notices** (`eye`, `speed`, `jumpHeight`, `step`), never an engine's constants.
  `camera.walk.engine` names the engine and allows one value for now.
- **Engines load on demand and may start asynchronously**, as a WebAssembly engine has to.
- **One contract test suite per engine** (`test/physics.contract.js`).

What the seam does not cover: how a move feels differs between engines, so tuning is redone after a swap; and
pushable items add moving bodies to the interface.

Design choices worth remembering:

- **Rules, not forces.** The body is moved by the game's rules and pushed out of overlaps. No masses, no friction.
- **Convex boxes, not meshes.** Colliders come from the config, so Node, the checks and the viewer agree.
- **A cylinder, not a capsule.** On a flat floor with upright boxes the round ends add nothing.
- **No stairs or ramps.** A room has one floor. Low boxes and the step height already allow raised platforms.
- **No server physics.** It would mean shipping scene loading to a server that today carries two source files.

## Implementation plan (phases)

### Phase 1 — The seam and the built-in engine (done, 29 November 2026)
**Done when:** the prototype's table above passes as unit tests in Node.
- `src/physics/engine.js`: the contract, `walkSettings`, `loadEngine`, `registerEngine`.
- `src/physics/builtin.js`: the walker, in fixed 1/120 s steps with the leftover time kept.
- `src/lib/solids.js`: `objectBox` moved out of `src/lint/geometry.js` (which re-exports it), and `sceneSolids`.
- `test/physics.contract.js`, `test/physics.builtin.test.js`, `test/physics.test.js`.
- `docs/guide/operator/internals/physics.md`.

### Phase 2 — Solid objects in a scene (done, 29 November 2026)
**Done when:** `check` is clean on every shipped scene and names a doorway that is too narrow.
- `src/config/schema.js`, `defaults.js`: `camera.walk` (`engine`, `eye`, optional `speed`, `run`, `step`,
  `jumpHeight`), off by default; per object `solid` (`false` or a condition).
- `src/prefabs/registry.js`: optional `solids(props)`, boxes with an optional `while`. The escape room's vault door
  declares one, so it is solid only until it opens and the whole room is reachable.
- `src/lib/walkMap.js`: free floor, flood fill, nearest free spot.
- `src/lint/walk.js`: `WALK_DOORWAY`, `WALK_START`, `WALK_CUT_OFF`, and the "on foot" part of `describe`.
- No shipped scene sets `camera.walk` yet.

### Phase 3 — Walking in the viewer (done, 29 November 2026)
**Done when:** a visitor walks, runs, jumps onto a bench and is stopped by a locked doorway, by key and by touch.
- `src/physics/walker.js`: `createWalker`, `walkInput`, `stickValue`.
- `src/scene/CameraRig.jsx`: `turn` (shared with `steer`) and `stride`; the engine is loaded only by a walking scene.
- `src/ui/useInput.js`: Space jumps on foot (it has nothing to zoom into there, so zoom keeps Space at a stop).
- `src/ui/WalkPad.jsx`: the touch stick and the jump button; hints in `defaults.js`.
- `public/scenes/walkabout/`: a human-sized example, the first shipped scene with `camera.walk`.
- The pedestal declares `solids` (its base and plinth), since its size box includes its rings.

### Phase 4 — Other visitors (done, 29 November 2026)
**Done when:** two browsers see each other walk and jump with feet on the floor, and `make bots` stays in budget.
- **No protocol change after all.** Section 6 planned a `walk` intent kind and a version bump. Every page of an
  event has the same scene, so each already knows the scene is walked in and how tall a walker is: walking stays a
  `free` intent with eye poses, and a server from before walking works.
- `src/scene/Avatars.jsx`: `avatarShape`, a person's height in a walked scene, feet `camera.walk.eye` under the eyes.
- `tools/loadtest/bots.js --walk`. Measured, 100 bots: 13.7 kB/s per bot all flying, 9.7 kB/s all on foot.

### Phase 5 — Standing on things (done, 29 November 2026)
**Done when:** the escape room's plates go down under feet, and stay down while both visitors stand on them.
- `src/physics/standing.js`: the key of the object under the visitor's feet, set by the camera rig.
- `src/prefabs/sdkCore.js`: `useStandingOn()` and `useWalking()`; the SDK is 1.1.0.
- `public/scenes/escape-room/prefabs/plate.js` holds its key while stood on in a walked scene, and while a visitor
  is at its stop in a flown one.
- **The escape room itself is walked in**, not a copy of it. Section 4 expected a human-sized variant, but the room
  was built at human size already (1.4 × 2.4 m doorways, a 1.35 m console), and a copy would have doubled five
  object types and eight stops.

### Phase 6 — A second engine, then pushable items (done, 29 November 2026)
**Done when:** Rapier passes `physicsContract` behind the seam, or the failures show what the interface lacks;
then a spike shows a crate pushed by one visitor and seen by another, with its traffic measured.

**The second engine.** `src/physics/rapier.js` (`@dimforge/rapier3d-compat` 0.21), asked for with
`camera.walk.engine: "rapier"`.
- It passes all 21 contract tests with the contract unchanged, and the walkabout scene plays alike under both
  engines in a browser (bench, jump, three steps, doorway, run, touch stick). The seam holds: nothing outside
  `src/physics/` changed but one enum value in the schema.
- What the adapter had to work round: the controller's 1 cm gap (the cylinder is that much smaller); a collider is
  found only after a world step (one of 1e-9 s is taken on a change; one of exactly 0 s empties the lookups the
  second time); a standing body drifts 1e-7 m a step; the controller does not report what it already rests against.
- The download: a chunk of 4,338 kB, 1,672 kB gzipped (the `-compat` build inlines the WebAssembly as base64),
  against 1.7 kB gzipped for the built-in engine. Only a scene that names it fetches it. The plain
  `@dimforge/rapier3d` build would be smaller but needs a WebAssembly plugin in Vite and in the tests.
- What the interface lacks, for items only: time for the world apart from a body. `world.step(body, …)` advances
  one body; loose items need `world.advance(seconds)` once a frame, whoever walks. Items stay outside the contract
  (`createItem`, `own`, `moveItem`, `advance`, `body.touched`): the built-in engine has none.

**The pushed crate.** `tools/loadtest/push.js`: two visitors, each with a Rapier world, one 20 kg crate, a real
sync server. The first pushes the crate north and stops; the second walks up and pushes it west.
- **No protocol change.** The crate is one shared key, `item:crate` → `[x, y, z, yaw]`. Whoever touches it takes
  it over at once and asks for the key's lease (`grab`); while it moves they write it; when it rests they write
  its place and `drop`. Everyone else shows what arrives, a little behind, sliding between the last two values.
- Measured (localhost):

  | Writes a second | Shown behind | Copies apart while pushed (mean) | Up from the pusher | Down to each visitor | Refused writes |
  | --- | --- | --- | --- | --- | --- |
  | 4 | 300 ms | 63–72 cm | 0.22 kB/s | 0.29 kB/s | 0 |
  | 8 | 250 ms | 49–60 cm | 0.42 kB/s | 0.56 kB/s | 0 |
  | 8 | 120 ms | 27–32 cm | 0.42 kB/s | 0.56 kB/s | 0 |
  | 8 | 60 ms | 18–22 cm | 0.42 kB/s | 0.56 kB/s | 0 |
  | 10 | 120 ms | 25–30 cm | 0.52 kB/s | 0.71 kB/s | 0 |
  | 15 | 120 ms | 26–31 cm | 0.81 kB/s | 1.09 kB/s | 2 |
  | 20 | 80 ms | 18–21 cm | 1.04 kB/s | 1.40 kB/s | 22 |

- A write is 51–54 B up and 69–73 B down. A crate at rest costs nothing. For scale: a walking visitor costs every
  other visitor 0.19 kB/s (13 B at 15 Hz), so a pushed crate as a shared key costs three times a visitor.
  As a binary entry beside the poses (10 B) it would cost 0.08 kB/s at 8 Hz.
- At rest the two copies are in the same place to the millimetre, as long as the last write arrived. Above the
  server's 10 writes a second per visitor writes are refused, and when the refused one was the last, the copies
  stayed 3–5 mm apart: the resting place has to be written until it is echoed.
- The distance while pushed is delay, not error: the crate moves at 2.7 m/s, and the watcher shows it 60–300 ms
  late plus up to one write interval.
- Taking over on touch took 1–12 ms to be confirmed, and the pusher does not wait for it.
- What the spike does not solve: two visitors pushing at once (only the lease holder pushes; the other is stopped
  by the crate); a crate pushing a second crate (two keys, two leases, 16 of the 10 writes a second); a visitor
  standing on a crate someone else moves.

**If pushable objects are built**, the spike says how: a binary item frame batched by the server's tick like the
poses, not shared keys; a `pushable` key on an object; the viewer moving the object's group from the item; and
Rapier for every visitor of such a scene. That is a feature of its own, with a plan of its own.

Each phase ships with its tests and its pages in `docs/guide/` (camera internals, scene reference, getting around,
exploratory rows), as `AGENTS.md` requires.

## Open decisions

| Decision | Recommended |
| --- | --- |
| Is walking a mode per scene, beside flying? | Yes: `camera.walk`, off by default |
| The shipped scenes: taller body, rebuilt at human size, or left flying? | Left flying; one new human-sized scene |
| Do visitors collide with each other? | No |
| Where does zoom go while Space jumps? | Enter and click |
| Pushable items | Later, after their own spike |
| Gravity and jump feel (18 m/s², 0.82 m) | Start there; tune in Phase 3 |

## Verification

1. `make check` passes after every phase; `test/walk.test.js` holds the numbers of section 2.
2. `node tools/scene.js check` is clean on every shipped scene; a scene with a 0.5 m doorway reports `WALK_DOORWAY`.
3. In the browser: walk the escape room start to finish on foot; no wall, locked doorway or desk can be passed;
   a 10 fps throttle changes nothing.
4. Two browsers: each sees the other's feet on the floor and a jump; both plates latch only with both standing.
5. `make bots` with 100 walkers: server egress at or under 2 MB/s, p95 echo under 150 ms.
6. `npx vitest run test/physics.rapier.test.js`: the second engine passes the contract; `node tools/loadtest/push.js`
   with a sync server running ends with both copies of the crate in the same place.

## Sources

- Rapier: [character controller](https://rapier.rs/docs/user_guides/javascript/character_controller),
  [determinism](https://rapier.rs/docs/user_guides/javascript/determinism); sizes from the npm packages
  `@dimforge/rapier3d` 0.21.0, `cannon-es` 0.20.0, `three-mesh-bvh` 0.10.0, `jolt-physics` 1.1.2
- Glenn Fiedler: [Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/),
  [Networked Physics in Virtual Reality](https://gafferongames.com/post/networked_physics_in_virtual_reality/)
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh), its player-movement demo
- [networked-aframe](https://github.com/networked-aframe/networked-aframe), ownership of shared entities
- This repository: `docs/research/realtime-sync.md`; the walking prototype's results are published in the articles
  of 29 November 2026 under `docs/guide/articles/`
