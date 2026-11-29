# Player physics, part 3: the plan for walking, jumping and solid objects

*Published 29 November 2026*

The research ends with a design note that recommends a small walking body written for RoomKit, switched on per scene, with objects made solid from the boxes they already declare. It splits the work into six phases and leaves six decisions to the owner. Nothing in the app has changed yet.

## The recommendation

The note is `docs/research/player-physics.md` in the repository. Its main points:

1. **No physics engine for walking.** A body moved by rules (gravity, a jump speed, sliding along what it touches) in plain JavaScript, beside the collision code that exists. Part 1 gave the sizes, part 2 the prototype's numbers.
2. **Walking is a third way to move, set per scene.** Flights between stops stay as they are. Where a visitor starts flying by hand today, a scene with walking puts them on their feet. Flying stays for the shipped scenes, the editor and the pictures.
3. **The scene sets the eye height.** The shipped rooms are built larger than a person, so the body, its step and its jump scale with an eye height the scene writes.
4. **Objects are solid by their height.** A box blocks when it overlaps the body, is stood on when its top is within a step, and is passed under when it starts above the head. An object can say it is not solid, or solid only while a condition holds, which is what an opened door needs.
5. **Each page moves its own visitor.** The server stays a relay. Others see a walker through the positions that flying already sends, with one new message kind so the avatar stands on the floor.
6. **Visitors do not collide with each other**, because each page sees the others 150 ms late.
7. **A plate goes down under feet.** The body knows what it stands on, and a scene's object can ask. That also mends a gap of today: moving by hand lets go of a plate.
8. **Pushable items come later**, after research of their own. They are where an engine pays for its download.

## The phases

| Phase | What | Done when |
| --- | --- | --- |
| 1 | The walker as a pure module with tests | The prototype's results pass as unit tests in Node |
| 2 | Solid objects: scene keys, three new scene checks, the read-back | `check` is clean on every shipped scene and names a doorway that is too narrow |
| 3 | Walking in the viewer: keys, touch stick, reduced motion | A visitor walks, runs, jumps onto a bench and is stopped by a locked doorway |
| 4 | Other visitors: the new message kind, avatars on the floor | Two browsers see each other walk and jump; the load test stays in budget |
| 5 | Standing on things, and a human-sized escape room | Both plates go down only under two visitors' feet |
| 6 | Pushable items (optional) | A spike shows a crate pushed by one visitor and seen by another |

Each phase can ship alone. After phase 1 nothing is visible; after phase 3 one visitor can walk; phases 4 and 5 make it a shared room.

## What is the owner's to decide

| Decision | Recommended |
| --- | --- |
| Is walking a mode per scene, beside flying? | Yes, off by default |
| The shipped scenes: a taller body, rebuilt at human size, or left flying? | Left flying, plus one new human-sized scene |
| Do visitors collide with each other? | No |
| Space jumps while walking; where does zoom go? | Enter and a click |
| Pushable items | Later |
| How a jump feels (0.82 m high, 0.6 s) | Start there, tune in the viewer |

## What the research changed in the docs

- A new book, **Articles**, on the landing page, with the three parts of this research.
- The design note `docs/research/player-physics.md`, in the form of the two notes already there.
- No page of the user, operator or tester books changed: they describe what the app does now, and it does not walk yet.
