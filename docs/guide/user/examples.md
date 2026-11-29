# Examples and ideas

This page describes the four example scenes that ship with Scene Rooms and some ideas for your own, so you can decide quickly whether a room fits what you want to show. Open each example and look at its files side by side.

## The examples

**RoomKit Cinema** (`public/scenes/cinema/`, the default and the home page). A cinema hall with six stops: the big screen playing an intro film, a wall of feature posters, a projection booth with six live screens, a server rack, an editor desk with a console, and four doors that lead to the other rooms and the documentation. Look here to see:

- a scene that opens on a stop instead of the whole room (`"camera": { "start": "welcome" }` in `scene.json`);
- a video on the cinema screen (`poi/01-welcome.json`, `media/intro.mp4`);
- two object types the scene brings along, rows of seats and a projector (`prefabs/seats.js`, `prefabs/projector.js`), placed as `decor`;
- doors with `openUrl` actions (`poi/06-exits.json`);
- live data: every booth screen and the numbers in the Booth panel read `data/showtimes.json` every 20 seconds, each through its own transform (`data/transforms.js`).

**kKEo Room** (`public/scenes/neo-room/`). Open it with `?scene=neo-room`. A green "Matrix" studio website with eight stops: a floating shape at the entrance, project frames on a wall, a wardrobe archive, an "about us" cinema screen, a server room for services, a desk with a contact form, and two control centres, one with a wall of nine screens and a smaller one opposite. Look here to see:

![The kKEo Room example seen whole from above, with its eight stops labelled](images/whole-room.png)

*kKEo Room.*

- one stop with several objects and a hand-placed camera (`poi/02-projects.json`);
- a stop with no camera at all, placed automatically (`poi/03-archive.json`);
- a panel written inside the point-of-interest file instead of Markdown (`poi/05-services.json`);
- a control desk where every screen shows something different: graphs, typed text, a picture, its own rain, and a console, a filterable table and a form you can use up close (`poi/07-control.json`);
- live data: the node table, the FLEET numbers, the NODE LOAD bars and the numbers in the Control panel all read `data/nodes.json` every 15 seconds. Edit that file and watch them change.

**Amber Gallery** (`public/scenes/gallery/`). A smaller amber room with two framed pictures and a cinema screen showing a poster. Open it with `?scene=gallery`. Look here to see:

- your own pictures in frames and on a screen (`media/`);
- a different theme, fog, easing curve and interface words, all in `scene.json`.

![The Amber Gallery example seen whole: an amber room with a portrait and a landscape in frames on the side walls, a cinema screen at the far end and a bench in the middle](images/gallery-room.png)

*Amber Gallery, seen whole.*

**Cyan Loft** (`public/scenes/loft/`). An L-shaped cyan room with three stops: a long wall of frames, a studio desk behind a partition, and a pedestal in the south wing. Open it with `?scene=loft`. Look here to see:

- a room that is not a box, drawn from a `footprint` (`scene.json`);
- picture frames and a door that react to clicks with `actions` (see [Making objects clickable](objects.md#making-objects-clickable)).

![The Cyan Loft example seen whole: an L-shaped cyan room with a pedestal in the near wing, frames along the far wall and a desk in the far corner](images/loft-room.png)

*Cyan Loft, seen whole.*

**Flat** (`public/scenes/flat/`). Three rooms in one scene: an amber hall along the south, a gallery and a studio north of it, joined by doorways in two interior walls. Open it with `?scene=flat`. Look here to see:

- interior walls with doorways (`room.walls` in `scene.json`), which the camera flies through from stop to stop;
- a picture hung on one face of an interior wall (`poi/gallery.json`);
- free flying that stays inside the rooms: walk through a doorway with `W`, and the walls stop you everywhere else.

**Escape room** (`public/scenes/escape-room/`). A game for two or more people in three rooms joined by vault doors, walked through on foot. Open it with `?scene=escape-room`, and send the address to a friend: everyone in it sees and changes the same puzzles. Look here to see:

- stops and doorways that stay locked until puzzles are solved (`"lock"` in `poi/plate-west.json` and in `scene.json`);
- four puzzles brought along as the scene's own object types (`prefabs/`): a dial lock with a riddle on a desk screen, a panel of switches and lamps, two pressure plates that need two people at once, and glyph buttons pressed in an order;
- panel text that changes when a puzzle is solved (`"when"` in `poi/switches.json`);
- a ring on the exit that starts the game again for everyone (a `reset` action, `poi/exit.json`);
- walking turned on (`"camera": { "walk": { "eye": 1.6 } }` in `scene.json`), so a plate goes down only under someone's feet and a shut vault door stops you.

**Walkabout** (`public/scenes/walkabout/`). A small human-sized place that is walked in, not flown through. Open it with `?scene=walkabout`. Look here to see:

- a scene that turns walking on (`"camera": { "walk": { "eye": 1.6 } }` in `scene.json`);
- a bench to jump onto, three steps to climb and a low stage to walk onto (`poi/hall.json`, `poi/steps.json`, `poi/garden.json`);
- two rooms joined by a doorway a person fits through (`room.walls` in `scene.json`).

## A room made from a description

All four examples were laid out by hand. A room can also be written by a coding agent (Claude Code, Codex and the like) from a paragraph such as "a gallery, 20 by 30 metres, three pictures on the far wall and a desk in the corner facing the door". The repository is set up for that: the agent writes the files, checks them with `node tools/scene.js check`, and keeps your paragraph in the scene's `brief.json` together with what must therefore be true, so the check also tells you later whether the room still matches. The same goes for new object types: described in words, written as a small module, checked without a browser, and shown in a showroom scene with one stop per type. See [Making a new scene](new-scene.md#keeping-the-description) and, for the commands, the operator guide's [Commands](../operator/operations/commands.md).

## Ideas

| Idea | Objects to use |
| --- | --- |
| Portfolio: one frame per project, an "about" screen, a contact desk | `pictureFrame` with `image`, `cinemaScreen`, `desk` |
| Virtual exhibition: artworks with captions and a floating sculpture | `pictureFrame` with `exhibit`, `pedestal` |
| Product tour: one stop per feature, a video on the big screen | `cinemaScreen` with `source: "video"`, `primitive` |
| Team page: a wardrobe "archive" of past projects, a timeline of the company | `wardrobe`, `timeline` blocks |
| Event page: programme on the screen, sign-up form at the desk | `list` and `form` blocks |
| Live status board: service health, sales figures or a stream from the stage | `controlDesk` with `stats`, `dashboard` and graph screens fed from a `feed`; `cinemaScreen` with an `.m3u8` video |

> **Note.** A room is meant for a handful of stops (up to nine). For long text, such as documentation, link out to a normal web page from a panel.
