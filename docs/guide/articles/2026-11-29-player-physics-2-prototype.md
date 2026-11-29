# Player physics, part 2: a prototype walker passes on the shipped scenes

*Published 29 November 2026*

A 120-line prototype of a walking body, run in Node against the seven shipped scenes, walks, jumps, steps up and stops at walls, and costs about a microsecond per step. It also found two things that have to change before walking can ship: the scenes are built larger than a person, and a door object keeps its doorway shut.

## What was built

The prototype lives outside the repository and is thrown away after the research. It has two parts:

- **The body.** An upright cylinder 0.3 m in radius and 1.7 m tall, standing on its feet. Each step applies gravity, a jump, the wished walking direction, then pushes the body out of whatever it overlaps and puts it on the highest surface under its feet.
- **The world.** The room's outline, its pillars and interior walls, its locked doorways, and one box per placed object, taken from the `geometry` every object type already declares.

The settings used: walking 4 m/s, running 7 m/s, gravity 18 m/s², jump speed 5.5 m/s, step-up 0.3 m, and a fixed step of 1/120 s.

## What it showed

| Question | Result |
| --- | --- |
| Does gravity work? | A drop from 3 m lands after 0.58 s, as free fall predicts |
| Does a wall stop the body? | Running east in the escape room stops at x = 11.700, exactly one radius from the wall at 12; a diagonal run slides along the wall |
| Does a doorway let it through? | The 1.4 m doorway passes a body that arrives up to 0.5 m off centre; a locked doorway stops it |
| How high is a jump? | 0.82 m, 0.60 s in the air; a running jump covers 4.2 m; under a 2.4 m lintel the head stops at 2.40 m |
| Which furniture can be jumped onto? | The benches (tops at 0.50, 0.55 and 0.70 m): yes. The armchair (0.90 m) and the glyph console (1.35 m): no |
| Does step-up work? | Boxes up to 0.30 m are walked onto; 0.35 m blocks. Walking off the far edge returns to the floor without a fall |
| Does the body know what it stands on? | Walking across a pressure plate reports "on plate" from 0.49 s to 0.92 s, and nothing before or after |
| How much time does it take? | 1.36 µs per step in the cinema (25 solids), 0.62 µs in neo-room; a 60 Hz frame needs two steps, about 0.003 ms |
| And in a far larger scene? | 21 µs per step with 1,000 solids and no spatial grid, still under 0.05 ms a frame |

### A fixed step is not optional

A 0.2 m wall was run at with one step per frame, then with fixed 8.3 ms steps.

| Speed, frame length | One step per frame | Fixed steps |
| --- | --- | --- |
| 7 m/s, 50 ms | held | held |
| 10 m/s, 50 ms | through the wall | held |
| 7 m/s, 100 ms | through the wall | held |
| 7 m/s, 250 ms | through the wall | held |

A slow frame is enough to walk through a wall unless the frame is cut into equal steps. The same ten seconds of input, played at 60 frames a second and at random frame lengths between 5 and 50 ms, ended 13 cm apart.

## The two findings that change the plan

### The scenes are larger than a person

The cameras at the stops stand between 2.9 and 5.0 m high in the cinema, with a median of 3.6 m; the median is 3.0 to 3.3 m in loft, gallery and neo-room. A desk is 2.19 m tall, a door 4.45 m, the doorways in `flat` 2.6 m wide and 4.4 m high. The rooms were built for a camera that flies, so a body with eyes at 1.6 m would look up at a desk.

Walking therefore needs an eye height that a scene sets for itself, with the body, the step and the jump scaled to it. A new scene built for walking would use human sizes; the shipped ones would set a taller body or stay with flying.

### A door object blocks its own doorway

With every lock open, only 33.4 % of the escape room's floor can be reached on foot. The vault door is an object with a box, and the box stays in the doorway after the door has swung open. Removing the door objects from the test makes the whole room reachable.

An object therefore needs a way to say when it is solid: never, always, or only while a condition holds. The conditions that locks already use fit.

### Smaller things

- The boxes are loose. A desk is one box that includes its chair, and a picture frame's box reaches 1.9 m into the room, above head height. Good enough to start; a type can declare finer boxes later.
- Wall-mounted and overhead objects need no special rule. Whether a box blocks follows from its height alone: the cinema's projector and every picture frame are passed under.
- In the other six scenes, between 99.9 % and 100 % of the standable floor can be reached, and all 31 stops have free floor under their camera.

## What comes next

Phase 3 is the design note, `docs/research/player-physics.md`: the recommended design, what was rejected, the implementation in phases, and the decisions that are the owner's to take.
