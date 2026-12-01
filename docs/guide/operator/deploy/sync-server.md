# Running the sync server

Shared events ([how they work](../internals/multiplayer.md)) need one small server, `server/index.js`: Node 22 or later, two dependencies (`ws`, `zod`), in memory, about 60 MB resident. The static site stays where it is (GitHub Pages or any web server); the page connects to the sync server over a WebSocket.

## Locally

```bash
make server            # ws://localhost:8787  (PORT=… npm run server)
make dev               # the viewer; Vite proxies /ws to the sync server
```

`http://localhost:8787/` is the [lobby](#the-lobby-links-for-joining): a link for joining each scene. `make server` points it at the viewer on port 5173; with the viewer elsewhere, say so: `make server PORT=5180`, or `make server SITE_URL=http://localhost:5180/`.

Open two browsers on `http://localhost:5180/?scene=loft&event=demo` and fly about. `make bots` (`BOTS=100`) joins 100 fake visitors to the event `load` and prints the traffic. `node tools/loadtest/bots.js --walk` makes them visitors on foot, who stand still part of the time. `node tools/loadtest/push.js` is an experiment, not a load test: two visitors push one crate between them and it prints the crate's traffic (`--hz` writes a second, `--delay` ms the watcher shows it behind).

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | listen port |
| `HOST` | `0.0.0.0` | bind address |
| `ORIGINS` | any | comma-separated page origins allowed to connect, such as `https://example.github.io`. Set it in production: a browser sends its `Origin`, and the server refuses others with 403 |
| `TICK_HZ` | `10` | how often changed poses go out |
| `MAX_CLIENTS` | `200` | per event |
| `MAX_BUFFERED_KB` | `1024` | how far a visitor's connection may fall behind before the server drops it. A quarter of this already stops sending it position frames (the next one replaces them anyway); beyond it the connection is closed and the page reconnects and resumes. It keeps a visitor who stopped reading from filling the server's memory |
| `EMPTY_TTL_MS` | `60000` | how long an event with nobody in it stays open; coming back in time keeps it, and its state |
| `STATE_DIR` | none | directory for one JSON snapshot per event (the shared state, not the visitors), written every `PERSIST_MS` when it changed and on shutdown, restored when the event opens again. A write that fails (a full or read-only volume) is tried again on the next round, so nothing is lost once the volume is fixed |
| `PERSIST_MS` | `10000` | how often changed state is written to `STATE_DIR` |
| `STATUS_TOKEN` | none | token for `/status`: requests must send `Authorization: Bearer <token>`. Without it, `/status` answers only requests from the server's own machine |
| `SITE_URL` | none | the viewer's address, such as `https://example.github.io/roomkit/`. With it, `/` is the lobby; without it, `/` is 404 |
| `SCENES` | the site's list | comma-separated scene names for the lobby, in place of the site's `scenes/index.json` |
| `SYNC_URL` | from the request | this server's address as browsers reach it, such as `wss://sync.example.com`, for the lobby's links. Set it when the proxy in front does not pass on the host name or `X-Forwarded-Proto` |
| `LOG` | | `debug` logs every join and leave |

Endpoints besides `/ws/<event>`: `/` (the lobby, when `SITE_URL` is set), `/healthz` (`ok`) and `/status` (JSON: per event, the scene, counts of messages, bytes, poses, ops, clients and keys). `/status` names every live event, and knowing an event's name is enough to join it, so it is not public: set `STATUS_TOKEN` and call `curl -H "Authorization: Bearer $STATUS_TOKEN" https://<host>/status`, or, without a token, ask from the server's machine (`curl http://127.0.0.1:8787/status`). Anyone else gets 404.

An event is named by its path (`/ws/<name>`, letters, digits, `-` and `_`) and belongs to the scene of its first visitor; a visitor of another scene is refused. An event with nobody in it (and nobody left who could resume) closes after a minute; with `STATE_DIR` its state is kept.

## The lobby: links for joining

With `SITE_URL` set, the server answers `/` with one page: every scene of the site, each a link that opens the viewer in a shared event on this server (`<site>/?scene=<scene>&event=<event>&sync=<this server>`). It is the address to hand out: whoever opens the same link meets in the same room.

- **Which scenes.** The server holds no scenes. It reads the site's `scenes/index.json` and each scene's `title`, at most once a minute, so a scene added to the site appears by itself. `SCENES=cinema,loft` lists only those. When the site cannot be reached the page still comes, with the last list it could read and the reason.
- **Which event.** A scene's link joins the event named after the scene (`loft`), so everyone who comes through the lobby lands together. Typing a **room name** makes links for a room of one's own: room `team` is the event `team-loft` in the loft and `team-cinema` in the cinema. The scene is part of the name because an event belongs to the scene of its first visitor.
- **Open events.** The page also lists the events that are open, with how many are in each, but only to a reader who may read `/status`: a request from the server's own machine, or one with the `STATUS_TOKEN`. Everyone else sees the scenes only, since an event's name is all it takes to join it.
- **What it is made of.** Plain HTML, no script, nothing loaded from elsewhere (`server/lobby.js`); the room name is a form the server answers. It needs no build and is in the Docker image.

With the compose file below, `SITE_URL=https://example.github.io/roomkit/` makes `https://sync.example.com/` the lobby. `ORIGINS` is about who may connect, and the lobby's links open the site, so the two go together: the site's origin must be among `ORIGINS` when that is set.

## Docker

```bash
docker build -f server/Dockerfile -t scene-rooms-sync .
docker run -d --name sync -p 8787:8787 -e ORIGINS=https://example.github.io -v sync-state:/state -e STATE_DIR=/state scene-rooms-sync
```

`server/compose.yml` adds Caddy in front, which obtains a TLS certificate for `SYNC_HOST` and proxies to the server, so the page can connect over `wss://`:

```bash
SYNC_HOST=sync.example.com ORIGINS=https://example.github.io SITE_URL=https://example.github.io/roomkit/ docker compose -f server/compose.yml up -d
```

## Pointing the page at it

Either in the scene (`scene.json`):

```json
"multiplayer": { "url": "wss://sync.example.com", "event": "opening-night" }
```

or in the address: `https://example.github.io/roomkit/?scene=cinema&event=opening-night&sync=wss://sync.example.com`. `?event=` and `?sync=` override the scene. With no `url` the page connects to its own origin, which suits a reverse proxy that serves the site and forwards `/ws/` to the server.

A page served over `https://` can only connect to `wss://`, so the server needs TLS in production (Caddy above, or any proxy that terminates TLS and forwards WebSockets).

## Sizing

One event of 100 visitors all flying at once is about 1.3 MB/s out and 1 % of a CPU core on a laptop; parked visitors cost nothing between ticks. Watch `/status` and, in the viewer, Options → General → *Show performance overlay* (the `net` line: round trip, kB/s in and out).
