# Shared events (multiplayer)

A scene can be shown as an **event**: every visitor of the same event sees the others as avatars and sees the same scene state (a paused film, a switched-off console). This page explains the design; [Running the sync server](../deploy/sync-server.md) explains how to host it. The code is `server/` (Node, no React), `src/net/` (the viewer's side) and `src/net/protocol.js` (shared by both).

## When a page is part of an event

The viewer joins an event when the address has `?event=<name>` or the scene's `scene.json` sets `multiplayer.event`. The server is `?sync=<ws url>`, else `multiplayer.url`, else the page's own origin (`wss://host/ws/<event>`); in development Vite proxies `/ws` to `make server`. Without an event nothing in `src/net/` runs and the viewer costs nothing extra.

Visitors are anonymous: a name and a colour, chosen in **Options → Online** and remembered in the browser (`localStorage`). A tab keeps a resume token in `sessionStorage`, so a reload or a dropped connection within 30 seconds gets the same avatar back.

## Two kinds of data, one socket

| | Poses (where everyone is) | Scene state (what everyone changed) |
| --- | --- | --- |
| Rate | up to 15 per second per visitor, but only while flying by hand | rare: a click |
| Loss | harmless; the newest value wins | not acceptable; every client must end up the same |
| Wire | binary frames: 13 bytes per visitor (`src/net/protocol.js`) | JSON, validated with zod on both ends |
| Server | collects the newest pose per visitor and sends **one frame per tick** (10 Hz) with every pose that changed | orders every write with one sequence number per event and forwards it; last writer wins, in the server's order |

### Flights are intents, not streams

Most of the time a visitor is parked at a stop or zoomed on a screen, and a move between stops is a deterministic flight (`src/lib/flight.js`, used by `CameraRig` and by the avatars alike). So the camera reports an **intent**: where it starts, where it goes, how long and with which curve. Every peer replays the same flight locally and the avatar glides with no traffic at all. Only **free flight** (WASD, middle-drag) streams poses, and only while the camera actually moves. In a 100-visitor event the steady state is a few packets per second in total, not 100 × 10 Hz.

Worst case, everyone free-flying at once: 99 × 13 bytes × 10 ticks ≈ 13 kB/s per visitor, ≈ 1.3 MB/s out of the server. `make bots` measures it (`tools/loadtest/bots.js`).

### Poses are drawn slightly in the past

A peer's pose samples are interpolated 150 ms behind arrival (`src/scene/Avatars.jsx`), so there is always a next sample to move towards and an uneven network shows as a small delay rather than jitter. The figure is then not put on that spot but follows it (`stepRide`, `src/lib/ride.js`): each frame it closes part of the gap, with a speed that changes smoothly, so after a late or lost pose it glides from where it was last drawn to where the visitor now is, about a tenth of a second further behind. Only a visitor seen for the first time is put straight on the spot. A visitor never sees their own avatar, and the server never corrects the local camera.

### Visitors on foot

In a scene visitors walk in (`camera.walk`), walking is flying by hand as far as the network goes: a `free` intent, then eye poses on the same binary channel, at most 15 a second and none while the visitor stands still. Nothing in the protocol changed, and a server from before walking works.

What changes is the figure. Every page of an event has the same scene, so each page knows the scene is walked in and how tall a walker is. `avatarShape` (`src/scene/Avatars.jsx`) then draws a person riding a segway (`src/scene/segway.js`): the head at the eyes, the feet on the deck and the wheels `camera.walk.eye` below the eyes, which is the floor for a visitor on foot and the top of a bench for one standing on it. The rider and the head take the visitor's colour, the machine is grey. The scene has no lights, so the parts carry their shading as vertex colours, and each part is one instanced mesh for all visitors.

The figure leans with its speed, which no message carries: `stepRide` takes it from how fast the figure follows its poses, along the way it faces. Forward leans it forward, backward leans it back, up to 15° at 3.5 m/s and faster, about the axle, so the wheels stay on the floor; a step sideways leans nothing. The wheels turn with the distance rolled. With *reduced motion* set in the system the figure stays upright and its wheels still.

A jump of 0.6 s arrives as five or six poses (the server relays ten a second) and is drawn 150 ms late. Height follows faster than the place on the floor, so a jump keeps at least 85% of its rise (`test/ride.test.js`).

Visitors do not bump into each other. Each page sees the others 150 ms in the past, so two pages would not agree on who pushed whom.

Measured with `make bots` on one machine, 100 bots for 15 s: 13.7 kB/s down per bot when all fly without pause, and 9.7 kB/s when all are on foot (`--walk`: four seconds walking, two standing, a jump as each walk begins).

## Shared state

The state of an event is a flat map **key → JSON value** (`src/net/shared.js`). A prefab reads a key with `useShared(key, initial)` and writes it with the setter it gets back; a scene author writes one from a click with the `set` and `toggle` actions. Writes are optimistic: the page shows the new value at once, sends it, and replaces it with the server's ordered version when that arrives, so everyone converges on the same order. When the server refuses the write instead (`reject`: over the rate limit, held by another visitor, stale, too big), the page drops its guess and shows the server's value again. A control that changes a value continuously, like the video scrubber, should send it once at the end of the gesture, not on every movement. Late joiners receive the whole map in the `welcome`.

Conventions:

- A screen's state uses the screen's session key as a prefix: `<scene>:<poi>:<slot>/<screen id>.video` holds `{ playing, at, t0, rate }` for a video screen (`src/net/videoSync.js`): the media time `at` it had at server time `t0`, so a late joiner seeks to the right moment from the server clock, which every client estimates from its pings.
- A prefab's own keys are given by the scene author, such as the control desk's `switch.key` (`booth.power` in the `cinema` scene).
- Keys are limited to 200 characters, values to 4 kB, writes to 10 per second per visitor, and an event holds at most 2000 keys (a write or a grab of a new key beyond that is rejected with `limit`). Every other message a visitor sends that is passed on to the room (flight intents, holds, profile changes, grabs, drops) shares a second budget of 10 per second; beyond it the message is dropped, and a grab is answered with a `limit` reject. Pings are not counted.

### Leases

For continuous manipulation (dragging an object, later) a client may `grab` a key: the server records it as the holder and refuses other writers until the holder `drop`s it, disconnects, or stays silent for 5 seconds (an op refreshes the lease). `grabShared` / `dropShared` in `src/net/shared.js`; the editor's handles call them around a drag.

### Held open

Some state lasts only while somebody keeps it up: the wardrobe's and the server rack's doors are open while a visitor has that stop's panel open, and a door stands ajar while a visitor is asked whether to go through. Writing that into the shared map would leave a door open for ever when the visitor who opened it closes the tab. So it travels as presence instead (`src/net/held.js`): each page tells the room the short list of keys it *holds* (`hold`, at most 16, the whole list each time), and a key counts as held while this page or any peer holds it. The server keeps the list with the client, not in the state: it is gone with the visitor's `leave`, it is never persisted, and a page says it again after every `welcome`.

A component uses one hook: `const open = useHeld(key, on)` holds `key` while `on` is true and returns whether anyone holds it (`on` itself outside an event). The keys in use are `poi:<stop id>` (someone has that stop's panel open; it is what every prefab receives as `active`, so in an event `active` means "in focus for anyone") and `ask:<stop id or decor>:<slot>` (someone is asked about that door's link). Use the shared map for what should stay as it was left (a switch), and a hold for what should fall back when nobody is there.

### Standing on something

In a scene visitors walk in, an object can ask whether this page's visitor stands on it: the SDK's `useStandingOn()`. The camera rig tells `src/physics/standing.js` the key of the object under the body's feet, every frame while the visitor walks, and the hook compares it with the key of the object that calls it. It answers for this page's visitor only. What the others stand on travels as a held key: a pressure plate calls `useHeld(key, useStandingOn())`, so the plate is down for everyone while anyone stands on it, and comes up when they step off or leave. No new message was needed.

A visitor who is at a stop but not walking stands on nothing: in a walked scene a plate answers to feet, not to the stop.

### Conditions and locks

A condition (`src/lib/condition.js`) is a test on both kinds of state at once: `{ shared: { key: value }, held: [key], not }`. The loader validates it, the scene checks read its keys, and the viewer binds it to the live state in `src/net/condition.js`: `isMet(cond)` answers now, `useCondition(cond)` re-renders when any shared value or hold changes. Three places use it:

- a stop's `lock`: `store.goTo` refuses a stop whose lock is shut and shows its `message` (store `notify`, drawn by `Notice` in `src/ui/Overlays.jsx`); the top bar draws the stop dimmed with ⊘;
- a doorway's `lock`: `roomColliders` adds a solid strip across the opening with the lock attached, and `collide` lets the camera through only while `isOpen(lock)`, which `CameraRig` sets to `isMet`;
- a block's `when`: the panel draws the block only while it holds.

Every visitor evaluates conditions against the same ordered state, so they agree without the server knowing anything of puzzles. A puzzle that *latches* (a lock that stays open, plates that only need to be down together once) writes a shared key when its condition first holds; several visitors may write the same `true`, which is harmless. The `reset` action sets keys back to `null`, which `getShared` reads as unset. The server does not check answers: whoever can read the scene's files can read a puzzle's solution, which suits games among friends, not contests.

### Why not a CRDT

Yjs or Automerge would add 100–300 kB and solve offline merging the event does not need, and they cannot enforce "one holder per object". A server that orders ops gives the same convergence in a few dozen lines, with a clear place for rules.

## Protocol summary

A connection opens at `/ws/<event>` and sends a `join` (`{ t, v, scene, name, color, resume? }`) as its first frame; the server answers `welcome` (`{ id, token, now, seq, tickMs, peers, state }`) or `error` and closes. Right after the `welcome` it sends one `POSES` frame with the latest pose of every peer that flies by hand, because poses are otherwise sent only when they change and a peer that has stopped would show at the start of its flight. After that:

| From the client | From the server |
| --- | --- |
| binary `POSE` (own pose, ≤ 20 per second) | binary `POSES` (changed poses, once per tick) |
| `intent` (a flight) | `intent` (with `id` and the server time `at`) |
| `op { key, value, base? }` | `state { key, value, seq, by }` or `reject { key, reason }` |
| `grab { key }`, `drop { key }` | `lease { key, owner, until }` |
| `hold { keys }` | `hold { id, keys }` (also once per holding peer after a `welcome`) |
| `profile { name?, color? }` | `profile`, `join`, `leave` |
| `ping { c }` | `pong { c, s }` |

`base` makes an op a compare-and-set: it lands only if the key is still at that sequence. Every message shape is a zod schema in `src/net/protocol.js`; anything that does not parse is dropped.

## Liveness and reconnection

The client pings every 2 s and treats the connection as dead when a ping has gone unanswered for 10 s (3 s after the tab becomes visible again), because a socket can stay open for minutes after the network is gone: it closes the socket with code 4003 and reconnects. Only an unanswered ping counts, so a background tab with slowed timers is not mistaken for a dead connection; the server pings the socket every 15 s and counts a pong as "still here", so a background tab (whose timers the browser slows down) keeps its place; a client silent for 45 s is dropped and its peers get `leave`. A dropped client is kept as a ghost for 30 s: a reconnect with its token gets the same id. A reconnect with the token of a client that is still connected (its old connection is dead but the server has not noticed yet) takes over that client: the old connection is closed with code 4004, the peers see no leave and no join, and a late close of the old connection is ignored. The client reconnects by itself with exponential backoff (0.5 s to 15 s), at once when the tab becomes visible again, and after every `welcome` tells the room where the visitor is now: parked where the camera is, flying by hand from here, or, only if a flight is still under way, the rest of that flight. It does not send the old flight again, which would make every peer replay it from the start.

## Limits and scaling

One Node process holds thousands of such connections; the design limits are per event, not per process: 200 clients (`MAX_CLIENTS`), 10 Hz (`TICK_HZ`). Avatars are drawn for the nearest 120 peers, name tags for the nearest 40 within 30 m. The server is single-process by design: an event lives in one room; run more processes behind a path-based proxy if you ever need more events than one machine serves.
