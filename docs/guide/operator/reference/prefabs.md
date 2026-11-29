# Prefab reference

This page lists every object type with its props, defaults, origin and the placement hints used when a POI has no `camera` or `marker`. The source is `src/prefabs/<Name>.meta.js` (the props schema with its defaults, media props and placement) and `src/prefabs/<Name>.jsx` (geometry). Props are validated when the scene loads: a wrong type or a key not in the table below is an error. Every prefab faces local **+Z**. The parts of each prefab a scene can bind a click action to are listed in [Actions and hotspots](actions.md).

How to read the placement columns: `focus` is the local point the camera looks at. The camera stands `distance` metres in front of it along local +Z, at world height `cam y` (`—` means `focus.y + 0.3`). The marker hangs at the local point `marker`. `h`, `w` and `e` stand for the `height`, `width` and `elevation` props.

Each type also declares its **geometry**: the box of its solid body and what its origin sits on (floor, wall, ceiling or free). Scene checks use it to find objects outside the room or overlapping, and wall placement uses it to set an object flush. Print the current figures for every type, including a scene's own, with `node tools/scene.js prefabs [scene]`.

## Floor objects

### desk

A desk with monitor, keyboard and chair. Origin: floor centre. The seated user faces −Z; viewers stand on the +Z side.

| Prop | Default | Notes |
| --- | --- | --- |
| `screen` | `"rain"` | a source name (`"rain"`, `"image"`, `"video"`, …) or a full screen config `{ source, title, lines, … }` with the same keys as a [control desk screen](#controldesk) |
| `src` | `null` | media file for an `image`/`video` screen given by name; resolved against the scene folder (a screen config carries its own `src`) |
| `chair` | `true` | |
| `zoom` | `true` | `false` makes the monitor not clickable (see [Zoomable screens](#zoomable-screens)) |

Placement: focus `[0, 1.6, 0]`, distance `6`, cam y `2.9`, marker `[0, 2.8, 0]`.

### wardrobe

Two-door wardrobe with shelf, boxes, rod and garments. Origin: floor centre. Doors open while its POI's panel is shown.

| Prop | Default | Notes |
| --- | --- | --- |
| `width` | `2.4` | |
| `height` | `4.2` | |
| `depth` | `1.2` | |
| `openOnFocus` | `true` | `false` keeps the doors shut |
| `openAngle` | `105` | degrees |

Placement: focus `[0, h × 0.5, 0]`, distance `max(6, h × 1.9)`, cam y `h × 0.58`, marker `[0, h + 0.7, 0]`.

### pedestal

Plinth with a floating, rotating solid and orbit rings. Origin: floor centre.

| Prop | Default | Notes |
| --- | --- | --- |
| `shape` | `"icosahedron"` | any shape from `primitive` |
| `height` | `3` | height of the floating solid's centre |
| `size` | `1.2` | radius of the solid; also scales the rings |
| `rings` | `true` | |

Placement: focus `[0, h − 0.1, 0]`, distance `12.5`, cam y `3.4`, marker `[0, h + 1.9, 0]`.

On foot (a scene with `camera.walk`) its low base disc is walked onto and its plinth is in the way; the rings and the floating shape are not solid.

### controlDesk

A curved control-centre console made of desk segments on an arc, with sloped panels of blinking buttons, keyboards and knobs, operator chairs inside the curve, and a wall of screens on posts behind it. Origin: **floor at the middle of the desk**; operators sit on the +Z side, and the arc's centre is at local `[0, 0, radius]`.

| Prop | Default | Notes |
| --- | --- | --- |
| `radius` | `4` | arc radius of the desk |
| `arc` | `70` | degrees the desk spans |
| `segments` | `3` | desk segments; each gets its own console |
| `chairs` | `2` | chairs, spaced evenly around the middle of the arc |
| `screens` | six `{}` | one entry per screen, filled **left to right, top row first**; see below |
| `columns` | `3` | screens per row; rows = `ceil(screens / columns)` |
| `switch` | `null` | a master switch on the console: `{ key, label?, on }`, where `key` is the shared state it flips and `on` what it starts as; adds the `switch` hotspot |
| `screenWidth` | `1.6` | every screen |
| `screenHeight` | `0.95` | every screen; the bottom row starts at 1.65 m |

Each entry of `screens` configures that screen alone:

| Key | Used by | Notes |
| --- | --- | --- |
| `source` | all | `"rain"` (default), `"image"`, `"video"`, `"text"`, `"graph"`, `"stats"`, or the interactive `"terminal"`, `"dashboard"`, `"form"`; anything else is an error when the scene loads |
| `src` | `image`, `video` | file path, resolved against the scene folder. A video `src` ending in `.m3u8` is an HLS live stream (see below) |
| `label` | `rain` | caption in the middle of this screen's **own** rain; without `label` and `color` the screen shows the shared rain with the POI's `screenLabel` |
| `title` | all canvas-drawn sources | text in the title bar |
| `lines` | `text` | array of strings, typed out at about 45 characters per second, then repeated after 5 s (shown at once with reduced motion); about 7 lines fit |
| `graph` | `graph` | `"wave"` (signal, default), `"bars"` (levels) or `"radar"` (sweep with fading contacts); the title bar shows a readout. Without `values`/`points` it animates demo data |
| `values` | `graph` | numbers (up to 256): one bar each for `bars`, the series for `wave` (its last 120 points). Bars ease toward new values |
| `points` | `graph` (`radar`) | blips `{ "angle": degrees clockwise from the top, "distance": 0–1, "label"? }`, up to 64; a label shows while its blip glows |
| `min`, `max` | `graph` | the range `values` are drawn in; default the data's own range (bars start at 0) |
| `readout` | `graph` | title-bar text instead of the computed one (latest wave value, mean of the bars, number of contacts) |
| `stats` | `stats` | up to 8 `{ "value", "label", "unit"?, "delta"? }`, the same items as the panel's `stats` block, drawn as big numbers; a `delta` starting with `+` (or a positive number) shows ▲, with `-` ▼. A changed value flashes |
| `color` | all canvas-drawn sources | CSS colour for this screen only (and its zoomed-in overlay): `#hex`, `rgb()`/`hsl()` or a colour name, nothing else (it reaches a style, and a feed may set it); default `theme.accent` |
| `prompt` | `terminal` | text before the input, default `"> "` |
| `lines` | `terminal` | banner shown until the first command |
| `commands` | `terminal` | `{ "name": "one line" \| ["several", "lines"] }`; names are matched lower-case. Built in: `help`, `clear`, `goto <n\|id>`, `exit` |
| `rows` | `dashboard` | array of flat records |
| `columns` | `dashboard` | fields to show, in order; default the keys of the first row |
| `filters` | `dashboard` | fields that get a chip group (All + each distinct value) |
| `value` | `dashboard` | numeric field drawn as a bar, scaled to the largest value in `rows` |
| `form` | `form` | `{ fields, submit, action }`, the same shape as the panel's `form` block |
| `feed` | all | live data for this screen: a URL, or `{ url, refresh, stream, transform }`. Its values are merged over the keys above as they arrive; see [Live data](../extending/live-data.md) |
| `zoom` | all | `false` makes this screen not clickable |
| `id` | all | names the screen: keeps its interactive state and is the hotspot a scene binds an action to (default `scr0`, `scr1`, … on a control desk) |

```json
"screens": [
  { "source": "graph", "graph": "wave", "title": "NETWORK" },
  { "source": "text", "title": "STATUS", "lines": ["> core ..... OK", "> uplink ... OK"] },
  { "source": "graph", "graph": "radar", "title": "PERIMETER" },
  { "source": "image", "src": "media/floorplan.svg" },
  { "source": "rain", "label": "uplink // secure", "color": "#b8ffcc" },
  { "source": "graph", "graph": "bars", "title": "LOAD", "color": "#ffb000" }
]
```

Placement (`top` = upper edge of the screen wall): focus `[0, (1.65 + top) / 2, −0.85]`, distance `9.5`, cam y `3.2`, marker `[0, top + 0.55, −0.85]`. Leave about `radius + 1` metres behind the origin for the screens and posts, and about `radius` metres in front for the chairs.

#### Zoomable screens

Every `ScreenSurface` inside a POI's objects is clickable unless its `zoom` is `false`. Screens in `decor` are not: `PoiObjects` (`src/scene/Experience.jsx`) provides the POI id through `PoiContext`, and decor has none. The first click on a screen of another POI calls `goTo` for that POI; a click on a screen of the current POI zooms into it (see [Navigation and the camera](../internals/camera.md#zooming-into-a-screen)).

The interactive sources keep their state per screen (`src/scene/screenState.js`), keyed by the POI's id and the screen's `id` (the control desk passes `scr0`, `scr1`, … unless a screen has its own `id`). The state lives until the page reloads; it is not saved anywhere.

#### Live screens and streams

A screen with a `feed` shows its own keys as placeholders, then the feed's values merged over them, refreshed in place (the canvas is not rebuilt, so typing and animation carry on). Its title bar shows a blinking `…` until the first answer and a `!` while the feed fails; the last good data stays. Zoomed in, a live dashboard or terminal shows the same live data and "not updating" when the feed fails. See [Live data](../extending/live-data.md).

A `video` screen whose `src` ends in `.m3u8` plays an HLS live stream: natively where the browser supports it (Safari, recent Chrome), otherwise through hls.js, which is downloaded only then. The stream's playlist and segments must be served with CORS headers, like any video drawn in WebGL. Each stream runs its own decoder; keep to one or two per scene.

With `switch: { "key": "booth.power", "label": "console power", "on": true }` the desk gets a master switch (hotspot `switch`) on its right segment. Clicking it flips the shared key, so in an event everyone sees the console lights go out; outside one the page alone does. Bind an action to `switch` to replace that default.

### serverRack

A row of 1.05 m cabinets with blinking LEDs, a cable tray and cables to the ceiling, behind a four-panel centre-opening bi-fold door in a frame. Origin: floor centre of the row. The door folds open while its POI's panel is shown, like the wardrobe's: each side's outer panel swings out on the frame and its inner panel folds back onto it, so the pairs stack at the edges.

| Prop | Default | Notes |
| --- | --- | --- |
| `count` | `4` | cabinets, 1.1 m apart along x; the door spans them all |
| `height` | `5.2` | |
| `cables` | `true` | tray and cables |
| `ceiling` | `null` | where the cables end; `null` = `room.height` |
| `openOnFocus` | `true` | `false` keeps the door shut |
| `openAngle` | `85` | degrees the outer panels swing out (0–90); `90` folds each pair flat |

Hotspots: `rack` (the cabinets) and `doors` (all four panels).

Placement: focus `[0, 2.8, 0]`, distance `9.2`, cam y `3.1`, marker `[0, h + 0.7, 1.4]`.

### bench

A plain block. Origin: floor centre.

| Prop | Default |
| --- | --- |
| `width` | `5.6` |
| `height` | `0.7` |
| `depth` | `0.9` |

Placement: focus `[0, h, 0]`, distance `5`, cam y `2.5`, marker `[0, h + 1.2, 0]`.

## Wall objects

### pictureFrame

A frame, 0.14 m deep, with an inner mat, a caption and optional image and exhibit. Origin: **wall surface at the frame's centre**.

| Prop | Default | Notes |
| --- | --- | --- |
| `width` | `2.9` | |
| `height` | `2.1` | |
| `image` | `null` | shown inside the mat, cropped to cover |
| `exhibit` | `null` | a shape floating and rotating 1.3 m in front of the frame |
| `caption` | `true` | two short "text" lines under the frame |
| `zoom` | `true` | `false` makes the image not clickable |

Placement: focus `[0, 0, 1.3]`, distance `7`, cam y `—`, marker `[0, h/2 + 0.7, 0.6]`.

### cinemaScreen

A screen in a frame, with an optional stage and speakers. Origin: **wall surface at floor level**.

| Prop | Default | Notes |
| --- | --- | --- |
| `width` | `10` | screen width; the frame adds 0.5 |
| `height` | `5.6` | |
| `elevation` | `4.3` | height of the screen's centre |
| `source` | `"rain"` | any screen source (see `controlDesk` above): `"rain"`, `"image"`, `"video"`, `"text"`, `"graph"`, `"stats"`, `"terminal"`, `"dashboard"`, `"form"` |
| `src` | `null` | media file for `source` (an `.m3u8` URL plays as an HLS live stream) |
| `screen` | `null` | a full screen config, as for a [control desk screen](#controldesk) (`"stats"`, `"graph"`, a `feed`, …); when given it replaces `source` and `src` |
| `zoom` | `true` | `false` makes the screen not clickable; so does `zoom: false` in `screen` |
| `stage` | `true` | 2.6 m deep floor stage |
| `speakers` | `true` | at `±(w/2 + 1.4)` |

Placement: focus `[0, e − 0.2, 0]`, distance `12`, cam y `3.4`, marker `[0, e + h/2 + 0.65, 0.8]`.

### door

A door frame around a door wing with a handle, plus a swing arc on the floor. Only the wing is the `door` hotspot; the frame is decoration. When the `door` action is an `openUrl` with a `label`, the wing carries a nameplate with it, and while that action waits in `store.confirm` the wing swings ajar. Origin: wall surface at floor level.

| Prop | Default |
| --- | --- |
| `width` | `2.4` |
| `height` | `4.2` |

Placement: focus `[0, h/2, 0]`, distance `7`, cam y `3`, marker `[0, h + 0.6, 0.3]`.

## Generic

### primitive

One shape. Origin: the shape's centre.

| Prop | Default | Notes |
| --- | --- | --- |
| `shape` | `"box"` | `box`, `sphere`, `cylinder`, `cone`, `torus`, `torusKnot`, `icosahedron`, `dodecahedron`, `octahedron`, `tetrahedron`, `plane` |
| `size` | `1` | approximate bounding size in metres; `args` is derived from it (`shapeArgs()` in `src/scene/core.js`) |
| `args` | `null` | raw three.js geometry constructor arguments for `shape`; when given, they replace the size-derived ones |
| `fill` | `"main"` | `"main"`, `"fine"` or `false` (outline only) |
| `edge` | `"thick"` | `"thick"`, `"mid"`, `"thin"`, `"faint"`, `"glow"` or `false` |
| `spin` | `0` | rad/s around y |
| `float` | `0` | bob amplitude in metres |

Placement: focus `[0, 0, 0]`, distance `6`, cam y `—`, marker `[0, 1.4, 0]`.

## Scene-shipped types

A scene may declare further types in `scene.json › prefabs`, each a module in the scene folder (or at a URL on a host the operator allows) with its own schema, hotspots, placement and, for the editor, a title, a one-line blurb and a glyph. They are placed exactly like the types above; their props are whatever the module's `meta()` declares. The `loft` example ships a `lamp` (`public/scenes/loft/prefabs/lamp.js`). See [Scene-shipped prefabs](../extending/scene-prefabs.md).
