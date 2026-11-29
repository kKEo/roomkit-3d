# Walkers see each other standing, with no change to the protocol

*Published 29 November 2026*

In a shared room that is walked in, each visitor now sees the others as figures of a person's height that walk over the floor, jump and stand on furniture. The network protocol did not change, so a sync server from before walking keeps working.

## What visitors see

Open the same event of the Walkabout scene in two browsers, for example `?scene=walkabout&event=demo`. Where the other visitor used to be a head with a short body floating at camera height, there is now a standing figure: the head at eye level and a body that reaches the floor. It walks when the other walks, rises when they jump, and stands on the bench when they do. In scenes that are flown through, the short floating figure stays, because a camera has no feet.

Visitors do not bump into each other. Each page sees the others 150 ms in the past, so two pages would not agree on who pushed whom.

## Why the protocol could stay as it is

The research planned a new kind of message and a new protocol version, so that a page could tell the others "this visitor is on foot, and this tall". That turned out to be unnecessary. Everyone in an event has the same scene, and the scene says whether it is walked in and how high the eyes are (`camera.walk.eye`). Every page can therefore work out the figure by itself.

On the wire, walking is the same as flying by hand: one message that says "moving by hand from here", then eye positions of 11 bytes each, at most 15 a second, and none while the visitor stands still. A version bump would have cut off every page from every server that had not been updated together with it; now nothing has to be updated together.

## Measured

Two browsers and a sync server on one machine:

| Action in browser A | What browser B drew |
| --- | --- |
| At a stop | a figure with eyes at 1.60 m and feet at 0.00 m |
| Walking | the figure moving along the floor, feet at 0.00 m |
| A jump | eye heights rising from 1.60 to 2.39 m and back (a jump lifts the eyes to 2.44 m) |
| Jumping onto the 45 cm bench | eyes at 2.05 m, feet at 0.45 m: on the bench, not in it |
| Standing somewhere off the stops while a third browser joins | the newcomer drew the figure where it stood |
| Flying back to a stop with a number key | a replayed flight, as before |

The jump is the hard case: it lasts 0.6 s, and the server passes positions on ten times a second. Five positions above standing height arrived for it, the highest at 2.41 m, and the highest one drawn was 2.39 m, 5 cm under the peak of 2.44 m.

The load test, 100 bots for 15 seconds:

| Bots | Down per bot | Out of the server |
| --- | --- | --- |
| All flying without pause (the worst case the budget was sized for) | 13.7 kB/s | 1,370 kB/s |
| All on foot: four seconds walking, two standing, a jump as each walk begins | 9.7 kB/s | 969 kB/s |

No bot was dropped in either run, and a shared switch echoed back within 6 ms at the 95th percentile. Walking makes "many visitors moving" the usual case, but it stays inside the budget.

## What was built

- `avatarShape` in `src/scene/Avatars.jsx` decides the figure from the scene alone.
- `tools/loadtest/bots.js --walk` makes the load test's bots visitors on foot.
- The tester's book has a new table, [Walking together](../tester/exploring/exploratory.md#walking-together).

## What comes next

A pressure plate still goes down for a visitor who has that stop's panel open, not for one who stands on it. Phase 5 makes plates answer to feet, and gives the escape room a human-sized version to walk through.
