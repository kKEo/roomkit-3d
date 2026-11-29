# A second physics engine, and a crate pushed between two visitors

*Published 29 November 2026*

Rapier, a WebAssembly physics engine, now runs behind the same interface as the built-in walker and passes the same 21 tests without a change to them. With it, one visitor pushed a crate that a second visitor saw move and then pushed back, over the sync server as it is, and the cost on the wire was measured.

## The second engine

Walking was built behind a small interface so that the code computing it could be replaced. This phase replaced it, to find out whether that was true.

A scene asks for Rapier in one line:

```json
"camera": { "walk": { "engine": "rapier", "eye": 1.6 } }
```

- **The tests passed unchanged.** The 21 tests every engine has to pass ran against Rapier as they are: falling, walls, slow frames, jumps, steps, standing on a bench, doors that open, the escape room.
- **A browser cannot tell them apart.** The walkabout scene was walked under both engines by the same script. Both stop at the same spot before the bench, land on it after the same jump, climb the three steps and stop at the wall beside the doorway.
- **Nothing outside the physics folder changed** except one allowed value in the scene schema.

Rapier did not fit by itself. Its character controller keeps a 1 cm gap to everything, so the body's cylinder is made 1 cm smaller. It finds a new collider only after the world has taken a step, so the module takes one of next to no length when something changes. A body standing still slides by a ten-millionth of a metre a step, so sideways movement that nobody asked for is ignored. These are inside `src/physics/rapier.js`, and the rest of the app does not know about them.

## What it costs

| | Built-in engine | Rapier |
| --- | --- | --- |
| Download, gzipped | 1.7 kB | 1,672 kB |
| Who downloads it | every walked scene | only a scene that names it |
| Loose items | no | yes |

The viewer's own code is about 530 kB gzipped, so a scene on Rapier downloads four times as much. For walking alone that buys nothing. The built-in engine stays the default.

## The crate

What Rapier can do and the built-in engine cannot is loose things: a box under gravity that a walking body pushes. The module got them as an extra (`createItem`, `advance`), outside what every engine must do.

The experiment is `node tools/loadtest/push.js`. Two visitors join one event on a real sync server. Each has a Rapier world of their own and a copy of one 20 kg crate. The first walks into the crate, pushes it north and stops. The second walks up to it and pushes it west.

The sync protocol did not change:

1. The crate is one shared value, `item:crate`, holding its place and its turn.
2. A visitor who touches the crate takes it over at once and asks the server for the value's lease.
3. While the crate moves, its owner writes the value a few times a second.
4. When it comes to rest, the owner writes its place and lets the lease go.
5. Everyone else shows what arrives, a little behind, sliding between the last two values.

Both visitors ended with the crate in the same place, to the millimetre, after both pushes.

| Writes a second | Shown behind | Copies apart while pushed | Down to each visitor | Refused writes |
| --- | --- | --- | --- | --- |
| 4 | 300 ms | 63–72 cm | 0.29 kB/s | 0 |
| 8 | 120 ms | 27–32 cm | 0.56 kB/s | 0 |
| 8 | 60 ms | 18–22 cm | 0.56 kB/s | 0 |
| 10 | 120 ms | 25–30 cm | 0.71 kB/s | 0 |
| 15 | 120 ms | 26–31 cm | 1.09 kB/s | 2 |
| 20 | 80 ms | 18–21 cm | 1.40 kB/s | 22 |

What the numbers say:

- **A resting crate costs nothing.** Traffic exists only while it moves.
- **A pushed crate costs three times a walking visitor.** A visitor on foot costs every other visitor 0.19 kB/s. The crate as a shared value costs 0.56 kB/s at 8 writes a second, because each write is 70 bytes of text. As 10 bytes beside the camera poses it would cost 0.08 kB/s.
- **The server's limit is close.** A visitor may write 10 shared values a second. One crate at 8 writes fits; at 15 and 20 writes were refused. When the refused write was the last one, the two copies stayed 3 to 5 mm apart.
- **The distance while pushed is lateness.** The crate moves at 2.7 m a second and the watcher shows it 60 to 300 ms late. Showing it less late brings the copies closer, at the price of a jerkier crate when a write is late.
- **Taking over is quick.** The server confirmed the lease 1 to 12 ms after the touch, and the pusher does not wait for it.

## What is not solved

- Two visitors pushing the same crate at once: only the owner pushes, and the other is stopped by it.
- A crate pushing a second crate: two values and two leases, and more writes than the server allows one visitor.
- A crate left free to tip: a walker rolled it over and squeezed it 0.6 m up a wall in a corner. The crate in the experiment slides and turns but stays upright.

## What this means

Nothing changes for visitors or for scene authors today. No shipped scene uses Rapier, and no scene key makes an object pushable.

If pushable objects are built, the experiment says how: a binary frame for items, batched by the server like the poses, instead of shared values; a `pushable` key on an object; and Rapier for every visitor of such a scene. That is a feature with a plan of its own.

The details are on [Physics: a walking body](../operator/internals/physics.md#the-rapier-engine). To repeat the experiment, start the sync server ([The sync server](../operator/deploy/sync-server.md)) and run `node tools/loadtest/push.js`.
