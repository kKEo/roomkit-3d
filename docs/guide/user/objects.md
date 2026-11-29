# Choosing objects

This page describes each kind of object you can put in a room, with the settings you are most likely to change. You choose the kind with `"type"` and change its settings in `"props"`. The [Prefab reference](../operator/reference/prefabs.md) in the Operator guide lists every setting with its default.

```json
{ "type": "wardrobe", "position": [-14.4, 0, -10], "rotation": [0, 90, 0], "props": { "height": 3.5 } }
```

Leave out `"props"` to use the defaults. Sizes are in metres.

A room can also bring object types of its own: a developer puts a small module in the scene folder and lists it under `"prefabs"` in `scene.json`, and you place it like any type here. The `loft` example has a `lamp` made this way. See [Scene-shipped prefabs](../operator/extending/scene-prefabs.md) in the Operator guide.

## Things that stand on the floor

Put these at height `0`.

| Type | What it is | Settings worth knowing |
| --- | --- | --- |
| `desk` | A desk with a monitor, keyboard and chair. Visitors look at it from the chair side. | `screen`: `"rain"` (default), `"image"` or `"video"` with `src` for the file, or a full screen like the ones on a control desk (`{ "source": "text", "title": "…", "lines": [...] }`). `chair`: `false` to remove it. |
| `wardrobe` | A two-door wardrobe with clothes and boxes inside. Its doors swing open while its panel is shown (in a shared event: while anyone has it open). | `width`, `height`, `depth`. `openOnFocus`: `false` keeps it shut. |
| `pedestal` | A low stand with a slowly turning shape floating above it, wrapped in rings. | `shape`: `icosahedron`, `dodecahedron`, `octahedron`, `box`, `sphere`, `cone`, `torusKnot` and more. `height` of the floating shape. |
| `controlDesk` | A curved control-centre console with operator chairs and a wall of screens behind it. Every screen can show something different (see below). | `screens`: one entry per screen. `columns`: screens per row (3). `segments`, `radius`, `arc`: the shape of the desk. `chairs`: how many. |
| `serverRack` | A row of server cabinets with blinking lights and cables to the ceiling, behind a bi-fold door that folds open to both sides while its panel is shown (in a shared event: while anyone has it open). | `count` of cabinets. `cables`: `false` to remove the cables. `openOnFocus`: `false` keeps the door shut. |
| `bench` | A plain block to sit on, or use as a plinth. | `width`, `height`, `depth`. |

## Things that hang on a wall

The easy way is to name the wall and let the room work out the rest:

```json
{ "type": "pictureFrame", "at": { "wall": "west", "along": 0.4, "height": 3 } }
```

`wall` is `"north"` (the far wall when the room opens), `"south"`, `"east"` or `"west"`. `along` runs from `0`, the wall's left end as you face it, to `1`; leave it out for the middle. `height` is how high the object's origin sits: `0` for a door, the centre height for a frame. Things that stand on the floor take `at` too, and are set with their back against the wall.

You can still give `position` and `rotation` yourself instead: put the object at the wall's position (for example `15` across for the right wall) and turn it to face into the room.

## Saying where, without numbers

`at` has three more forms, and `facing` says which way a thing looks:

```json
{ "type": "desk", "name": "desk", "at": { "corner": "north-east" }, "facing": "west" }
{ "type": "pedestal", "at": { "centre": true } }
{ "type": "bench", "at": { "near": "desk", "side": "front", "gap": 1 }, "facing": "desk" }
```

- **In a corner**: `corner` is `"north-east"`, `"south-east"`, `"south-west"` or `"north-west"`. The object is pushed into the corner until it touches both walls; `inset` keeps it that many metres away from them.
- **In the middle**: `"centre": true`. `shift` moves it `[east, south]` metres from there.
- **Next to something**: `near` is the `name` you gave the other object, `side` is `left`, `right`, `front` or `behind` (as you see that object when you stand in front of it) or a compass side, and `gap` is the space between the two.
- **Facing**: a compass direction such as `"west"` or `"south-east"`, `"centre"` for the middle of the room, or the `name` of another object to look at. Use it in place of `rotation`.

Give a `name` to any object you want to refer to; each name can be used once.

| Type | What it is | Settings worth knowing |
| --- | --- | --- |
| `pictureFrame` | A frame. Give its **centre** height as the position's middle number. | `image`: a picture file such as `"media/photo.jpg"`. `width`, `height`. `exhibit`: a shape that floats in front of the frame, such as `"cone"`. |
| `cinemaScreen` | A big screen with a stage and two speakers. Put it at height `0`; the screen is raised for you. | `source`: `"rain"`, `"image"` or `"video"`, with `src`. `width`, `height`, `elevation` (height of the screen's centre). `stage`, `speakers`: `false` to remove them. |
| `door` | A door in its frame. Click the door wing to use its action; a `label` on an `openUrl` action is shown on the wing. Put it at height `0`. | `width`, `height`. |

![The About stop: a cinema screen full of green rain with the words "about // lorem" in the middle, speakers either side, and the About panel with a timeline](images/about.png)

*A `cinemaScreen` showing the shared rain and this stop's `screenLabel`.*

![The Contact stop: a desk with a monitor, keyboard and chair, seen from the chair side, with a contact form in the panel](images/contact.png)

*A `desk`. Its monitor shows the rain by default; the panel holds a form block.*

## Anything else

| Type | What it is | Settings worth knowing |
| --- | --- | --- |
| `primitive` | A single shape: `box`, `sphere`, `cylinder`, `cone`, `torus`, `torusKnot`, `icosahedron`, `dodecahedron`, `octahedron`, `tetrahedron` or `plane`. | `shape`, `size`. `spin`: turning speed. `float`: how far it bobs up and down. |

## Control desk screens

A `controlDesk` takes a list of screens. They fill the wall left to right, top row first, and each one is set up on its own:

![The Control stop: a curved console with chairs and a wall of nine screens in four columns showing a wave graph, status text, a radar, a floor plan, its own rain, a console, a table, a form and an amber bar chart](images/control.png)

*The control desk of the example room. Nine screens in four columns: the last one wraps onto a third row, and has its own amber `color`.*

```json
{
  "type": "controlDesk",
  "position": [12, 0, 9],
  "rotation": [0, -90, 0],
  "props": {
    "columns": 3,
    "screens": [
      { "source": "graph", "graph": "wave", "title": "NETWORK" },
      { "source": "text", "title": "STATUS", "lines": ["> core ..... OK", "> uplink ... OK"] },
      { "source": "graph", "graph": "radar", "title": "PERIMETER" },
      { "source": "image", "src": "media/floorplan.svg" },
      { "source": "rain", "label": "uplink // secure" },
      { "source": "graph", "graph": "bars", "title": "LOAD", "color": "#ffb000" }
    ]
  }
}
```

| A screen with… | Shows |
| --- | --- |
| `"source": "graph"` | a chart under a `title`: `"graph": "wave"` (a moving signal), `"bars"` (levels) or `"radar"` (a sweeping radar). Without numbers of your own it moves on its own; with `"values": [12, 40, 33]` it draws yours (see below) |
| `"source": "stats"` | big numbers with labels, like the `stats` block: `"stats": [{ "value": "99.9", "unit": "%", "label": "uptime", "delta": "+0.2" }]`, up to eight |
| `"source": "text"` | a `title` bar and your `lines`, typed out like a terminal, again and again |
| `"source": "image"` or `"video"` | the file in `src`, as for frames |
| `"source": "rain"` with a `label` | its own green rain with your words in the middle |
| nothing (`{}`) | the room's shared rain, with this stop's screen label |

Add `"color": "#ffb000"` to any graph, text or rain screen to give that one screen its own colour. Six screens in three columns make two rows; eight screens in four columns make two rows of four.

A graph can show your own numbers: `"values"` for `bars` (one bar each) and `wave` (a line through them), `"min"` and `"max"` for the scale, and `"readout"` for the text in its title bar. A radar takes `"points"`: `{ "angle": 45, "distance": 0.6, "label": "ship" }`, with the angle in degrees clockwise from the top and the distance from the centre (0 to 1).

## Live screens

A screen can fetch what it shows from a web address and keep it up to date, so a table, a graph or a row of numbers follows real data. Add a `feed`:

```json
{ "source": "stats", "title": "TODAY", "feed": { "url": "data/today.json", "refresh": 30 } }
```

- `url` is a file in the scene folder or a full `https://…` address that answers with the screen's settings, for example `{ "stats": [...] }` or `{ "rows": [...] }`.
- `refresh` fetches it again every so many seconds. Leave it out to fetch once.
- `stream` is an address that pushes updates as they happen (Server-Sent Events). Ask your operator if you have one.
- `transform` names a small function your operator wrote, for data that does not come in the screen's own shape. The example room's control desk uses one to turn `data/nodes.json` into its table, numbers and bars.

What you write next to `feed` shows until the first answer arrives. While the data is loading, the screen's title bar shows a blinking `…`. If the address stops answering, the last data stays and the title bar shows a `!`.

> **Note.** An address on another website only works if that site allows it (operators call this CORS). If a live screen shows a `!`, ask the site's owner or your operator.

## Screens you can use

Visitors can click any screen of a stop (control desk screens, the desk monitor, the cinema screen, pictures in frames) to step up to it, and press `Esc` to step back. Three kinds of screen do more once you are up close:

| A screen with… | Up close, visitors can… | Settings |
| --- | --- | --- |
| `"source": "terminal"` | type commands and read the answers | `title`, `lines` (shown before anything is typed), `prompt` (`"> "`), `commands`: each name answers with one line or a list of lines. `help`, `clear`, `goto 3` (or `goto contact`) and `exit` always work |
| `"source": "dashboard"` | filter a table by clicking chips or typing | `title`, `rows` (a list of records), `columns` (which fields, in order; all by default), `filters` (fields that get a row of chips), `value` (a number field drawn as a bar) |
| `"source": "form"` | fill in and send a form | `title`, `form`: the same `fields`, `submit` and `action` as the [form block](content.md) |

```json
{ "source": "terminal", "title": "CONSOLE",
  "lines": ["type help and press Enter"],
  "commands": { "status": ["core ... OK", "uplink ... OK"], "whoami": "visitor" } },
{ "source": "dashboard", "title": "NODES", "filters": ["region"], "value": "load",
  "rows": [
    { "node": "zion-01", "region": "south", "load": 42 },
    { "node": "neb-07", "region": "east", "load": 91 }
  ] },
{ "source": "form", "title": "REPORT",
  "form": { "fields": [{ "name": "subject", "label": "Subject" }], "submit": "File report" } }
```

![Up close to the NODES dashboard screen: a filter box, chip rows for region and status, and a table of nodes with the load column drawn as bars](images/dashboard.png)

*A `dashboard` screen up close. The `filters` become rows of chips and the `value` field is drawn as a bar.*

From across the room the screen shows a preview: the last lines typed, the filtered bars, or the empty form. What visitors typed or filtered stays on the screen after they step back, until the page is reloaded.

To stop a screen from being clicked, add `"zoom": false` to that screen, or to the `props` of a `desk`, `cinemaScreen` or `pictureFrame`. Screens of objects listed under `decor` in `scene.json` are not clickable unless you give them an action (next section).

## Making objects clickable

Any object can react to a click. Add `actions` next to its `props`, naming the part of the object and what the click does:

```json
{ "type": "pictureFrame", "position": [5, 3, -12],
  "actions": { "frame": { "type": "goTo", "poi": "studio" } } }
```

The part lights up when the mouse is over it. What you can click, per object: `pictureFrame` → `frame` and `image`; `desk` → `screen` and `chair`; `door` → `door`; `bench` → `bench`; `pedestal` → `solid`; `wardrobe` → `doors`; `serverRack` → `rack` and `doors`; `cinemaScreen` → `screen`; `controlDesk` → each screen by its `id` (or `scr0`, `scr1`, …); `primitive` → `shape`.

What a click can do:

| Action | Example | Effect |
| --- | --- | --- |
| go to a stop | `{ "type": "goTo", "poi": "studio" }` | flies there and opens its panel; `"poi": null` shows the whole room |
| open a link | `{ "type": "openUrl", "url": "https://example.com" }` | in a new tab (add `"newTab": false` to leave the page). Add `"label": "Gallery"` to name the place and `"confirm": true` to ask before going; a door shows the label on its wing and swings ajar while the question is open (in a shared event, for everyone) |
| hide or show the panel | `{ "type": "togglePanel" }` | the same as the `H` key |
| step up to a screen | `{ "type": "zoom", "screen": "scr2" }` | zooms into that screen of the current stop |
| start a game again | `{ "type": "reset", "prefixes": ["lock:", "lamps:"] }` | clears what the puzzles remember (every value whose name starts that way), for everyone in the room |

A misspelt part name is reported on the loading screen together with the names the object has. The `loft` example scene uses actions on its picture frames and its door.

## Locked stops and doorways

A stop can be locked until something has happened in the room: add `"lock"` to its file, with what must be true. A doorway in an interior wall takes the same `"lock"`, and then nobody can fly through it until it opens.

```json
"lock": { "shared": { "lock:open": true }, "message": "The vault is still sealed: open the dial lock first." }
```

`shared` names values that objects or clicks set (`"set"` and `"toggle"` actions, or puzzle objects), with the value each must have; `held` names things someone must be standing on at that moment. While the lock is shut the stop is dimmed in the top bar and a visitor who tries to go there reads your `message`. The `escape-room` example uses locks on stops and on two vault doors. The operator guide's [POI file reference](../operator/reference/poi-json.md#locks-and-conditions) has every detail.

## Solid objects

A scene can be set up for walking with `"camera": { "walk": { "eye": 1.6 } }` in `scene.json`. The viewer does not walk yet, but the checks already tell you whether such a scene can be walked round.

In a walking scene every object is solid by its size. To change that for one object, give it `"solid"`:

| You write | What it means |
| --- | --- |
| nothing | solid: a walker goes round it, or steps onto it when it is low |
| `"solid": false` | never in the way, like a rug or a hanging banner |
| `"solid": { "shared": { "gate:open": true }, "not": true }` | in the way until the shared value `gate:open` is true |

`node tools/scene.js describe <scene>` lists, under "on foot", what is in the way, what is walked onto and what is passed under.

## Pictures and videos

Put image and video files in the scene's `media/` folder and refer to them as `"media/name.jpg"`. Pictures are cropped to fill the frame without stretching. Videos play silently, on a loop. While a file is loading, or if it cannot be found, the screen shows the green rain instead. Zoomed into a video screen, visitors get a transport bar: pause and play, jump back to the start, 10 seconds back or forward, a scrubber, and the speed (¼×, ½×, 1×, 2×). `Space`, the arrow keys and `-`/`+` do the same.

> **Tip.** JPEG, PNG, SVG and WebP pictures all work. For videos, MP4 (H.264) plays in every browser.

**Live video.** A `video` screen can also play a live stream: give its address ending in `.m3u8` (HLS, the format most streaming services offer) as `src`. On a cinema screen, write it as `"source": "video", "src": "https://…/live.m3u8"`. The streaming service must allow your site to play it. One or two streams per room is plenty; each one costs the visitor's computer some work.

A cinema screen can show any kind of screen, not only pictures and videos: give it a whole screen as `"screen"`, for example `"screen": { "source": "stats", "feed": "data/today.json" }`.
