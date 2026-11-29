# The escape room is walked through, and its plates answer to feet

*Published 29 November 2026*

The escape room is now a scene visitors walk in: a shut vault door stops them, and a pressure plate goes down only while someone stands on it. Two visitors have to walk onto the two plates at the same time, which is what the puzzle was meant to ask from the start.

## What changed for players

Open `?scene=escape-room` and send the address to a friend.

- **You walk.** `W A S D` walk, `Shift` runs, `Space` jumps; on a phone a stick and a jump button appear. Number keys and markers still fly you to a stop.
- **Doors stop you.** A vault door is in the way until its puzzles are solved, then you walk through.
- **Plates need feet.** Flying to a plate's stop puts you in front of the plate, not on it. Hold `W` until you step onto it and it goes down for everyone. Step off and it comes up.

Before this, a plate went down for any visitor who had the plate's stop open, and moving by hand let go of it.

## Played with two browsers

| Step | Result |
| --- | --- |
| A walks at the shut first door | stopped at z −5.42, a body radius short of the door |
| The door's two puzzles are solved, A walks on | through the doorway to z −0.2 |
| A flies to the west plate's stop and stays there | the plate stays up |
| A holds `W` | A's body reports the plate under its feet; the plate is down in both browsers |
| A steps back off | the plate comes up in both |
| A back on, B walks onto the east plate | both plates held, and `plates:done` is set for both |
| Both step off | the plates come up; `plates:done` stays |

## How an object knows it is stood on

Two small pieces, and no new network message:

1. The walking body knows which solid is under its feet. The camera rig passes that object's key to a small store (`src/physics/standing.js`) on every frame of walking.
2. The scene SDK has two new hooks. `useStandingOn()` says whether this page's visitor stands on the object that calls it; `useWalking()` says whether the scene is walked in.

The plate combines them with the hook it already used:

```js
const down = useHeld(key, useWalking() ? useStandingOn() : active);
```

`useHeld` holds a key for everyone in the event while its second argument is true. So each page decides only about its own visitor's feet, and the existing held keys carry the answer to the others. In a scene that is flown through, the plate behaves as before.

The SDK version is now 1.1.0, since two keys were added. The details are in [Scene-shipped prefabs](../operator/extending/scene-prefabs.md#the-sdk).

## Why not a separate walking copy

The research expected a human-sized copy of the escape room, because the other shipped scenes are built two to three times larger than a person. The escape room is not: its doorways are 1.4 by 2.4 m and its console is 1.35 m tall. Turning walking on in the room itself took one line of `scene.json`, and a copy would have doubled five object types and eight stops.

## What is left

The walking plan has one optional phase left: a second physics engine behind the same interface, as proof that the plain JavaScript walker can be replaced, and after that items that can be pushed. Neither is needed for what exists now.
