# Scenes can now say what is solid and be checked for walking

*Published 29 November 2026*

A scene can now declare that visitors walk in it and how tall they are, an object can say when it is in the way, and the scene checks report a doorway too small for the body or a stop that cannot be walked to. The viewer still flies; this phase makes scenes ready for the walking that comes next.

## What a scene can write

**That it is walked in.** One key in `scene.json`:

```json
"camera": { "walk": { "eye": 1.6 } }
```

The eye height sets the scale. At 1.6 m the body is 0.6 m across and 1.7 m tall, walks at 4 m/s, steps onto edges up to 0.3 m and jumps 0.84 m. A scene built larger than life writes a taller eye and everything keeps its proportion. Speed, run, step and jump height can each be written out. The details are in [scene.json, Walking](../operator/reference/scene-json.md#walking).

**When an object is in the way.** Every object is solid by its type's size. One object can overrule that:

| In the stop file | Meaning |
| --- | --- |
| nothing | solid |
| `"solid": false` | never in the way |
| `"solid": { "shared": { "gate:open": true }, "not": true }` | in the way until `gate:open` is true |

**When a type is in the way.** An object type can now declare `solids`: finer boxes than its one size box, each with an optional condition. The escape room's vault door uses it, so the door is solid only until it opens, and no scene file had to change.

## What the checks say

In a scene with `camera.walk`, `node tools/scene.js check` has three new findings:

| Code | It means |
| --- | --- |
| `WALK_DOORWAY` | a doorway is narrower than the body or lower than its head |
| `WALK_START` | there is no free floor where the page opens |
| `WALK_CUT_OFF` | a stop cannot be walked to from where the page opens, even with every lock open |

They rest on a new **walk map**: a grid over the floor that marks where a body can stand and finds everything reachable from a spot. `describe` prints the result under "on foot".

## Tried on the escape room

A throwaway copy of the escape room with walking turned on reads:

```text
on foot: a body 0.6 m across and 1.7 m tall with eyes at 1.6 m; walks 4 m/s, runs 7 m/s; steps onto 0.3 m, jumps 0.84 m
  in the way: dial lock, clue desk, switch panel, glyph console, trophy, reset ring
  in the way only: first vault door while not (lock:open is true and lamps:solved is true), second vault door while not (plates:done is true and glyphs:solved is true)
  walked onto: west plate, east plate
  floor to stand on: 646 m², 100% of it reached from where the page opens with every lock open
```

The research had measured 33.4 % of the floor as reachable, because the vault doors stayed solid after opening. It is 100 % now. Narrowing the first doorway to 0.5 m in the same copy gave one `WALK_DOORWAY` and five `WALK_CUT_OFF` findings, one for each stop behind it.

## What did not change

- The viewer does not walk. `camera.walk` is read by the checks and by `describe` only, and every page that mentions it says so.
- No shipped scene sets `camera.walk`, so their checks read as before.
- A doorway that is too low also reports the stops behind it as cut off, because the wall over it is in the head's way.

## What comes next

Phase 3 puts the body under the camera: walking and running with the keys, a jump, a touch stick, and the walk map to set a visitor down on free floor.
