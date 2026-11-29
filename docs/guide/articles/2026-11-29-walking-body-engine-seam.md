# A walking body behind a replaceable physics engine

*Published 29 November 2026*

The first phase of walking is in the code: a body that falls, walks, jumps and stops at walls, computed in plain JavaScript behind an interface that another physics engine can take over. A visitor sees no change yet, because the viewer does not use it.

## Why a seam first

The research recommended plain JavaScript for walking, since a room is one flat floor plus boxes and the best engine would add 1,169 kB to the download ([part 1](2026-11-29-player-physics-1-engines.md)). The owner's condition was not to be tied to that choice. So the first thing built is the line between the app and the physics, and the plain JavaScript walker is one engine behind it.

## What was built

- **The contract** (`src/physics/engine.js`). An engine is loaded by name, makes a world from a room's solids, and steps a body once per frame. The caller reads the body's position, speed, whether it is on the ground, and what it stands on. Loading is always asynchronous, so an engine that has to download can fit later.
- **Settings in a visitor's terms.** A scene will write an eye height and, if it wants, a speed, a step and a jump height. Gravity and other constants stay inside the engine. An eye height of 3.2 m gives a body twice the size with a jump twice as high.
- **The solids** (`src/lib/solids.js`). One list of everything solid in a scene: pillars, wall pieces, locked doorways and the box of every placed object. A locked doorway carries its lock's condition, so it stops being solid when the lock opens.
- **The built-in engine** (`src/physics/builtin.js`). The prototype from [part 2](2026-11-29-player-physics-2-prototype.md), cleaned up. It cuts each frame into steps of 1/120 s.
- **The contract tests** (`test/physics.contract.js`). 21 tests that any engine must pass.

## What the tests hold

| Behaviour | Checked as |
| --- | --- |
| Falling | A drop from 3 m lands between 0.4 and 0.8 s and stays on the floor |
| Walking and running | 4 and 7 m/s, measured over a second |
| Walls | Stops one body radius short of a wall and slides along it |
| Slow frames | A 0.2 m wall holds at 60, 20, 10 and 4 frames a second |
| Jumping | The height and time in the air are within 10 and 20 % of the settings; no second jump in the air |
| Head room | The head stops at a low ceiling and under a lintel |
| Edges | An edge within the step height is walked onto and off; one 5 cm higher blocks |
| Furniture | A 0.7 m bench is jumped onto, and the body reports the bench as what it stands on |
| Conditions | A solid with a condition blocks until the condition changes |
| The escape room | The wall between the rooms and a locked doorway stop the body; crossing a plate reports the plate |

The whole suite, 789 tests, passes with `make check`.

## What it does not do yet

- The viewer still flies. Wiring the body to the camera, the keys and a touch stick is phase 3.
- Scene files have no keys for walking, and an open door's box would still block its doorway. Both are phase 2.
- Other visitors and pressure plates under feet are phases 4 and 5.

## For those who change the code

The new page [Physics: a walking body](../operator/internals/physics.md) describes the contract, the solids and how to add an engine. One rule matters most: nothing outside `src/physics/` imports an engine's module; everything goes through `loadEngine`.
