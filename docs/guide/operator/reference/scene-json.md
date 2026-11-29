# scene.json reference

This page lists every key of a scene's `scene.json`. Every key is optional except `poi`. What you give is deep-merged over the defaults: objects merge key by key, arrays replace.

## Top level

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `title` | string | `"Scene Rooms"` | `document.title` |
| `brand` | string | `"Scene/Rooms"` | header logo; each `/` is drawn dimmed |
| `lang` | string | `"en"` | `<html lang>` |
| `room` | object | below | |
| `theme` | object | below | |
| `camera` | object | below | |
| `effects` | object | below | |
| `multiplayer` | object | below | |
| `ui` | object | English strings | see [Interface strings](ui-strings.md) |
| `prefabs` | object | `{}` | the scene's own object types: type name → module path (relative to the scene folder) or URL; see [Scene-shipped prefabs](../extending/scene-prefabs.md) |
| `transforms` | object | `{}` | functions that turn live feed responses into screen fields or block data: name → module path (relative to the scene folder) or URL, with `#exportName` to pick an export (default `transform`); see [Live data](../extending/live-data.md) |
| `decor` | object[] | `[]` | non-interactive objects, same shape as [POI objects](poi-json.md) |
| `poi` | string[] | — | **required**; at least one path relative to the scene folder; the order is the navigation order. Number keys reach the first nine |

## room

The floor is at `y = 0`. By default the room is a `width` × `depth` box centred on the origin; give a `footprint` for any other outline.

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `width` | number > 0 | `30` | along x; ignored when `footprint` is given (then derived from it) |
| `height` | number > 0 | `9` | |
| `depth` | number > 0 | `30` | along z; ignored when `footprint` is given |
| `footprint` | `[x, z][]` (3 or more) | the `width` × `depth` rectangle | the floor outline as corners in order, either way round, without self-intersections. Walls, skirting and wall panels follow every edge; grids are clipped to it; the minimap draws it; the overview camera and flight arcs use its bounds and centroid. The `loft` example scene is an L |
| `grid.floor` | number ≥ 0 | `1.5` | floor grid spacing; `0` = none |
| `grid.ceiling` | number ≥ 0 | `3` | ceiling grid spacing; `0` = none |
| `wallPanels` | number ≥ 0 | `3` | spacing of vertical wall lines; `0` = none |
| `skirting` | number[] | `[0.35, 8.5]` | heights of horizontal wall lines |
| `pillars` | `[x, z][]` | `[]` | 1.1 m round pillars, floor to ceiling, also drawn on the minimap |
| `walls` | object[] | `[]` | interior walls that split the floor plan into rooms, each with its doorways; see [room.walls](#roomwalls) below |
| `lights` | `[x, y, z][]` | `[[0, 8.4, 0]]` | at least one. They light the hatch shader. A light within 0.8 m of the ceiling is drawn as a flush panel, a lower one as a pendant. |

### room.walls

Several rooms in one scene are one outline (`width` × `depth` or `footprint`) split by interior walls. Each wall is a straight run with gaps in it, `openings`, which a camera can pass through. `node tools/scene.js keys walls` prints these keys.

```json
"walls": [
  { "name": "hall wall", "from": [-18, 2], "to": [18, 2], "openings": [{ "distance": 9, "width": 2.6, "height": 4.4 }, { "distance": 27, "width": 2.6, "height": 4.4 }] },
  { "name": "divider", "from": [0, -12], "to": [0, 2], "openings": [{ "along": 0.5 }] }
]
```

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `name` | string | — | required and unique, not a compass side. Objects hang on a wall by it (`"at": { "wall": "divider", "face": "west" }`), expectations and the read-back name it |
| `from`, `to` | `[x, z]` | — | the ends of the wall's centre line; keep them on or inside the outline |
| `thickness` | number > 0 | `0.2` | metres |
| `height` | number > 0 | the ceiling | a wall more than a metre under the ceiling is a low partition: flights between stops go over it, and a camera flown by hand can too |
| `openings` | object[] | `[]` | the doorways, each one below |
| `openings.along` | 0–1 | `0.5` | where the opening's centre is, from the `from` end (0) to the `to` end (1) |
| `openings.distance` | metres ≥ 0 | — | the same in metres from the `from` end; give `along` or `distance`, not both |
| `openings.width` | number > 0 | `1.2` | metres; a flight between stops uses an opening at least 0.8 m wide |
| `openings.height` | number > 0 | `2.4` | metres from the floor; a wall over it (a lintel) fills the rest, unless the opening is as high as the wall |
| `openings.lock` | a condition, plus `message` | — | the doorway is solid to a camera flown by hand until the condition holds, and an object may stand in it (a door that shows the lock). See [Locks and conditions](poi-json.md#locks-and-conditions) |

What the walls do:

- **Drawing.** Each wall is drawn as solid stretches between its openings, with a lintel over each opening lower than the wall; the minimap and `plan` draw them with a gap at each doorway.
- **Flights between stops.** A flight from one stop to another that a tall wall separates goes through the doorways, the shortest way, passing each one 0.7 m under its top (at least 1 m up). The camera looks along the way and turns to the stop in the last part of the flight. Flights from outside the room (the intro, the overview) go over the walls as before.
- **Flying by hand.** With `camera.collide` the camera slides along interior walls and lintels like the outer walls, and leaves a room only through an opening. An opening with a `lock` is solid until its lock opens.
- **Automatic cameras.** A stop without a `camera` whose automatic one would stand behind an interior wall is pulled in front of it.
- **Checks.** `WALL_NAME_TAKEN`, `WALL_OUTSIDE`, `OPENING_PAST_END`, `OPENING_OVERLAP`, `OBJ_IN_WALL`, `OPENING_BLOCKED` (not for an opening with a `lock`, where a door belongs), `KEY_UNWRITTEN` and `KEY_UNHELD` for a lock waiting for a key nothing sets, `CAM_IN_WALL`, and `CAM_BLOCKED` for a wall between a camera and what it looks at; see the tester guide's scene checks.

The `flat` example scene is three rooms joined this way.

## theme

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `accent` | colour | `#00ff66` | lines, hatching, titles, buttons |
| `accentInk` | colour | `#001a0a` | text on accent buttons |
| `highlight` | colour | `#b8ffcc` | marker glow, rain captions, minimap camera |
| `background` | colour | `#000000` | clear colour, fog colour, rain fade |
| `text` | colour | `#bff7cf` | |
| `textDim` | colour | `#5fa877` | secondary text |
| `surface` | colour | `rgba(0,16,7,.74)` | panel background |
| `fog` | `[near, far]` | `[14, 46]` | metres from the camera |
| `fontsUrl` | string | Google Fonts URL for IBM Plex Mono and VT323 | stylesheet injected once; `""` = none |
| `fonts.display` | CSS font-family | `"VT323", "IBM Plex Mono", …` | titles, logo, numbers |
| `fonts.body` | CSS font-family | `"IBM Plex Mono", …` | everything else |
| `hatch.density` | number | `4.5` | lines per metre, main surfaces |
| `hatch.fineDensity` | number | `8` | small parts |
| `hatch.roomDensity` | number | `2.6` | room shell |
| `hatch.roomStrength` | number | `0.75` | room shell brightness |
| `scanlines` | boolean | `true` | CSS scanline overlay |
| `vignette` | boolean | `true` | CSS vignette overlay |
| `glyphs` | string | half-width katakana, digits, `<>/=+*#` | rain and heading-scramble characters |

Colours accept anything `THREE.Color` parses (hex, `rgb()`, CSS names), except `surface`, which goes straight to CSS and may use `rgba()`.

## camera

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `fov` | number | `55` | degrees, landscape viewports |
| `fovPortrait` | number | `68` | degrees, viewports taller than wide |
| `intro.position` | `[x, y, z]` | `[0, 6.5, 27]` | where the fly-in starts; outside the default room, so it flies through the wall |
| `intro.target` | `[x, y, z]` | `[0, 3, 0]` | where it looks at the start |
| `intro.duration` | number > 0 | `3200` | ms for the first flight |
| `overview.position` | `[x, y, z]` | computed | the whole-room view: where the app opens (with no `#poi` in the address), and where `0` and the logo go. Default `[0, height + 0.22·size, depth/2 + 0.28·size]`, with `size = max(width, depth)`: outside the front wall and above the ceiling, so the room shows like a model with the roof off |
| `overview.target` | `[x, y, z]` | computed | default `[0, 0, −0.06·depth]`; give both keys or neither |
| `start` | POI id, `{ position, target }` or `null` | `null` | where the page opens when the address has no `#poi`, instead of the overview: a POI id (must exist; the `cinema` example lands on its screen) or a fixed camera pose. A pose is flown to like the overview (no panel, no hash); `0` and the logo still go to `overview`. The editor's **Export…** writes the pose of the current view here |
| `freeFly` | boolean | `true` | `false` switches free flight off: the fly keys, the drag that looks around, the touchpad pinch, the finger gestures and the fly hint do nothing; the mouse wheel only moves between stops, and so does a drag or a swipe left or right |
| `collide` | boolean | `true` | a camera flown by hand slides along the walls, pillars, floor and ceiling instead of passing through them, once it is inside the room (it can still fly in from the overview); `false` lets it fly through them and out of the room |
| `walk` | object or `null` | `null` | makes this a scene visitors walk in: taking the camera by hand puts them on their feet instead of flying; see [Walking](#walking) |

## effects

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `ease` | `quint` \| `expo` \| `back` \| `sine` \| `linear` | `quint` | initial transition curve; visitors can change it in Options → Camera |
| `parallax` | number ≥ 0 | `0.8` | mouse parallax strength; forced to `0` with reduced motion |
| `warp` | number ≥ 0 | `12` | extra FOV in degrees mid-flight; forced to `0` with reduced motion |
| `particles` | integer ≥ 0 | `520` | falling dust points |
| `panelOffset` | number | `0.16` | fraction of the width the frame shifts left while the panel is open |
| `markers` | boolean | `true` | whether the floating diamonds are shown at start (toggle: `M`) |

## multiplayer

Shown as a shared event, every visitor of the page sees the others and the same scene state; see [Shared events](../internals/multiplayer.md) and [Running the sync server](../deploy/sync-server.md).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `url` | `ws://` or `wss://` URL, or `null` | `null` | the sync server; `null` means the page's own origin |
| `event` | string or `null` | `null` | the event every visitor of this scene joins; `null` means the page is a plain viewer unless the address says `?event=` |

`?event=<name>` and `?sync=<url>` in the address override both.

## Walking

`camera.walk` says that visitors walk in this scene: a body under gravity that walls and objects stop. Leave it out, or write `null`, for a scene that is only flown in.

In a walking scene W A S D walk over the floor, Shift runs and Space jumps; on a touchscreen a stick and a jump button appear. `camera.freeFly: false` turns walking off too, and `camera.collide` does not apply: a walker is always stopped. The shipped example is `walkabout`. The scene checks hold such a scene to its body: see the [walking checks](../../tester/running/scene-checks.md) and [Physics: a walking body](../internals/physics.md).

```json
"camera": { "walk": { "eye": 1.6 } }
```

| Key | Type | Default | Effect |
| --- | --- | --- | --- |
| `engine` | `"builtin"` or `"rapier"` | `"builtin"` | what computes the body. Both walk alike; `"rapier"` downloads 1.7 MB more and is for what only it can do ([Physics](../internals/physics.md#the-rapier-engine)) |
| `eye` | metres | `1.6` | floor to eyes. The body, its step, its jump and its speeds keep their proportion to it |
| `speed` | metres a second | 4 at `eye` 1.6 | walking |
| `run` | metres a second | 1.75 × `speed` | running |
| `step` | metres | 0.3 at `eye` 1.6 | the highest edge walked onto without a jump |
| `jumpHeight` | metres | 0.84 at `eye` 1.6 | how high a jump lifts the feet |

At `eye` 1.6 the body is 0.6 m across and 1.7 m tall. A scene built larger than life sets a taller eye: `"eye": 3.2` gives a body twice the size that walks twice as fast and jumps twice as high.

What stops the body is every wall and pillar, a doorway until its `lock` opens, and every object by its type's size, unless the object says otherwise with [`solid`](poi-json.md#object).
