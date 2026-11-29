# Player physics, part 1: a physics engine would add 1.2 MB to the download

*Published 29 November 2026*

Giving visitors a body that walks, jumps and bumps into furniture does not need a physics engine. The first phase of the research compared the engines on offer with what the rooms need, and the most capable one would roughly triple what a visitor downloads.

## What was asked

Today nobody walks in a room: the camera flies, a 30 cm ball around it slides along the walls, and furniture is not solid ([Camera and movement](../operator/internals/camera.md)). The research asks what it takes to add gravity, walking on the floor, jumping, and collisions with objects. It runs in four phases: outside research, a throwaway prototype, the design note, and a wrap-up. This article closes the first.

## What the candidates cost

Sizes were measured on 29 November 2026 from the packages on npm, compressed with `gzip -9`. For comparison, the two main chunks of the viewer's own build total 531 kB compressed.

| Candidate | Version, last release | Compressed size | What it gives |
| --- | --- | --- | --- |
| Rapier (`@dimforge/rapier3d`) | 0.21.0, September 2026 | 1,169 kB (the WebAssembly file alone; 3.08 MB raw) | Full rigid bodies, and a ready character controller with stepping over low obstacles and snapping to the ground |
| cannon-es | 0.20.0, August 2022 | 75 kB | Rigid bodies in plain JavaScript; no character controller; no release in four years |
| three-mesh-bvh | 0.10.0, November 2026 | 64 kB (whole module) | Fast collision against triangle meshes; its player-movement demo pushes a capsule out of the mesh |
| Jolt (`jolt-physics`) | 1.1.2, November 2026 | not measured; the package unpacks to 46.8 MB | Full engine, also WebAssembly |
| A controller written for RoomKit | none | a few kB | Only what the rooms need |

Two more facts about Rapier matter here. Its standard build gives the same result only on the same machine; identical results on every machine need a separate, slower build. And stepping over obstacles, the feature a walker needs most, is the part its own source marks as costly.

## Why the rooms need so little

- A room has one flat floor at height zero and one ceiling. There are no stairs, ramps or platforms.
- Every wall is already a collider: the camera's ball slides along the room's outline, the pillars, the interior walls and locked doorways.
- Every object type already declares a box (`geometry` in its meta). The scene checks use these boxes today; the viewer does not.
- Each visitor's page moves only that visitor. The server relays positions and never corrects them, so no two machines have to compute the same result.

A world of one floor plus boxes is what a small **kinematic controller** handles: a capsule that is moved by the rules of the game (gravity, a jump speed, sliding along what it touches) and not by forces. A triangle-mesh library solves a problem the rooms do not have, because nothing in a room is known only as a mesh.

## What the common practice says

- **A fixed time step.** Advance the body in equal small steps and let the picture blend between the last two, so a slow frame cannot push the body through a wall and a test in Node gives the same numbers as the browser.
- **Step-up and ground snap.** A walker should climb a low edge without jumping and stay on the ground when it walks off one. Rapier's defaults are a good starting point: step over obstacles up to a set height, snap down within a small distance.
- **One owner per moving thing.** Shared-room products that let visitors push objects give each object one owner at a time, whose page computes it and sends the result. RoomKit's leases on shared values are the same idea, ready to use if pushable items ever come.

## The direction after phase 1

1. Write the walking body in plain JavaScript, beside the collision code that exists.
2. Make objects solid from the boxes they already declare.
3. Keep pushable and throwable items for a later stage. That is where an engine earns its download, and it can then be loaded only by scenes that use it.

## What comes next

Phase 2 is a prototype that runs outside the repository against the shipped scenes. It has to show, with numbers, that a capsule against boxes gives a reliable "standing on something", that a visitor can step up and jump onto a bench, how much time a step costs, and which objects would block a walker by mistake.

## Sources

- [Rapier: character controller](https://rapier.rs/docs/user_guides/javascript/character_controller) and [determinism](https://rapier.rs/docs/user_guides/javascript/determinism)
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)
- [Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/) and [Networked Physics in Virtual Reality](https://gafferongames.com/post/networked_physics_in_virtual_reality/), Glenn Fiedler
- [networked-aframe](https://github.com/networked-aframe/networked-aframe), ownership of shared entities
