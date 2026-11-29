# Visitors can walk: a first scene on foot

*Published 29 November 2026*

In a scene that asks for it, a visitor now walks on the floor at eye height, runs, jumps, climbs low steps and is stopped by walls and furniture. A new example scene, Walkabout, shows it; every other scene is flown through as before.

## What a visitor gets

Open `?scene=walkabout`. At a stop, the keys that used to fly now walk:

| To… | Do this |
| --- | --- |
| Walk | `W` `A` `S` `D` |
| Run | hold `Shift` |
| Jump | `Space` |
| Look around | drag across the room |
| Return to a stop | a number key, an arrow key, or a click on a marker |

On a phone or tablet a stick appears at the bottom left and a jump button at the bottom right. Pushing the stick walks, pushing it all the way runs.

The scene has a bench to jump onto, three steps to climb to a platform, a doorway between two rooms, a low stage and a sculpture on a plinth. The full list of controls is in [Getting around, Walking](../user/getting-around.md#walking).

## How a scene turns it on

One key in `scene.json`, the same one the checks have read since the last phase:

```json
"camera": { "walk": { "eye": 1.6 } }
```

With it, taking the camera by hand puts the visitor on their feet instead of flying. Without it nothing changes, and the scene does not load the physics engine at all.

## Tested in a real browser

The viewer was driven with real key presses and touches. The numbers are the camera's position in metres.

| Action | Result |
| --- | --- |
| `W` for 0.6 s from the Hall stop | moved 2.42 m at an eye height of 1.60 m (4 m/s) |
| `W` held into the bench | stopped at z −6.05, one body radius short of the bench's edge at −6.35 |
| A short run-up and `Space` | landed on the bench: eyes at 2.05 m, and the body reported the bench under its feet |
| `Space` standing on the bench | eyes reached 2.84 m, a jump of 0.79 m |
| Walking at the steps | eyes at 1.85, 2.10, then 2.35 m on the first step, the second and the platform, without a jump |
| `S` from the Hall stop for 2 s | through the 1.2 m doorway into the south room |
| `W` beside the doorway | stopped at the wall, 0.3 m from its face |
| `Shift` + `W` for 1 s | 7.24 m |
| `1` while walking | a flight back to the Hall stop |
| Touch stick pushed halfway, then fully, 1 s each | 1.62 m, then 2.03 m until the bench stopped it; releasing stopped the body |
| Touch jump button | eyes reached 2.41 m |

With reduced motion the same walk went through the doorway and stopped at the wall in the same way; only the easing when taking over is left out.

## What was built

- **The walker** (`src/physics/walker.js`). It builds the engine's world from a scene, sets the body down under the camera on the nearest free floor, and turns the keys, the stick and the direction of the gaze into where the eyes are.
- **The camera rig** walks when the scene has `camera.walk` and flies otherwise. Turning the gaze is shared by both.
- **The touch stick and jump button** (`src/ui/WalkPad.jsx`), shown only on a touchscreen in a walking scene.
- **Walkabout**, the first shipped scene built at human size.
- **The pedestal** now says what is solid about it: its low base and its plinth. Its size box includes its rings and is 4.6 m wide, which would have stopped a walker far from the plinth.

The whole suite, 823 tests, passes.

## Choices worth knowing

- `Space` jumps only while walking. At a stop it still looks closer at a screen, so no key had to move.
- `Q`, `E`, the wheel and a pinch do nothing on foot.
- A walker is always stopped by what is solid, whatever `camera.collide` says.
- From the whole-room view, walking sets the visitor down on the floor inside the room by the nearest wall.

## What it does not do yet

- Other visitors still see a walker as a floating head at eye height. Standing avatars are the next phase.
- A pressure plate does not yet go down under a walker's feet. That is the phase after.
- The shipped scenes other than Walkabout are larger than a person and stay flown through.
