# Interface strings

This page lists every word of the interface a scene can replace through `scene.json` → `ui`. Give only the keys you change; the rest keep the English defaults from `src/config/defaults.js`. A key not in this table is a load error. `{name}` placeholders are filled in at runtime.

| Key | Default | Where |
| --- | --- | --- |
| `loading` | `Initializing room` | loading screen (see the note below) |
| `loadError` | `Could not load the scene` | heading above the error list |
| `feedLoading` | `Loading live data…` | a live panel block before its first answer |
| `feedError` | `Live data could not be loaded` | a live panel block whose feed failed with nothing to show; tooltip of the zoomed screen's "not updating" note |
| `feedStale` | `not updating` | next to a live block or in a zoomed screen's title bar while its feed fails (the last data stays) |
| `unsupported` | `This browser cannot show the room` | heading of the screen shown when the browser has no WebGL 2 |
| `unsupportedHint` | `The room is drawn with WebGL 2, which this browser does not support …` | text under `unsupported` |
| `kicker` | `{n} of {total}` | above the panel title; `{n}` and `{total}` are zero-padded |
| `hint` | `[←][→] or mouse wheel — move, [1]–[{keys}] areas, [0] whole room, [Space] look closer, click a marker in the room, drag to look around, [W][A][S][D] fly` | bottom hint; `[x]` renders as a key cap; `{total}` is the POI count and `{keys}` the highest number key (at most 9) |
| `goTo` | `Go to {label}` | accessible name of marker labels |
| `locked` | `Locked: solve what keeps it shut first` | the line shown when a visitor tries to go to a stop whose `lock` is shut, unless the lock has a `message` |
| `lockedTitle` | `{label} (locked)` | tooltip and accessible name of a locked stop in the top bar |
| `resetDone` | `A fresh start: {n} values cleared` | the line shown after a `reset` action |
| `home` | `view the whole room (0)` | accessible name of the logo, after the brand |
| `navLabel` | `Areas of the room` | accessible name of the top navigation |
| `hidePanel` / `showPanel` | `Hide content panel (H)` / `Show content panel (H)` | panel button |
| `hideMarkers` / `showMarkers` | `Hide floating markers (M)` / `Show floating markers (M)` | marker button |
| `options` | `Options` | Options button and panel heading |
| `enterFullscreen` / `exitFullscreen` | `Full screen` / `Leave full screen` | full screen button, at the right end of the top bar on a touchscreen |
| `optionsTabs.general`, `.camera`, `.system`, `.online` | `General`, `Camera`, `System`, `Online` | Options tabs (Online only in an event) |
| `online` | `{n} online` | the header badge in an event |
| `onlineTitle`, `onlineNobody`, `onlineYou`, `onlineHint` | `Visitors in this event`, … | Options → Online |
| `onlineStatus.connecting`, `.reconnecting`, `.online`, `.closed`, `.idle` | `Connecting…`, … | the connection, in the badge's tooltip and Options → Online |
| `yourName`, `yourColor` | `Your name`, `Your colour` | Options → Online |
| `resolution`, `resolutionAuto` | `Render resolution`, `Auto (screen, up to 2×)` | General |
| `fpsLimit`, `fpsUnlimited` | `Frame rate limit`, `Unlimited (display refresh)` | General |
| `particlesLevel`, `particlesLevels.1`, `.0.5`, `.0` | `Dust particles`, `All`, `Half`, `Off` | General |
| `gpuPower`, `gpuPowers.high-performance`, `.default`, `.low-power` | `GPU preference`, `Performance (discrete GPU)`, `Browser default`, `Battery saver (integrated GPU)` | General |
| `antialias` | `Smooth edges (antialiasing)` | General |
| `perfOverlay` | `Show performance overlay` | General |
| `needsReload`, `reload` | `Takes effect after a reload.`, `Reload now` | General, after changing antialiasing or GPU preference |
| `resetDefaults` | `Restore defaults` | General |
| `easeLabel` | `Transition curve` | Camera |
| `ease.quint`, `ease.expo`, `ease.back`, `ease.sine`, `ease.linear` | descriptions such as `Quint in-out (smooth start and stop)` | Camera select options |
| `parallax` | `Parallax` | Camera |
| `warp` | `Warp effect (FOV change in flight)` | Camera |
| `systemSections.rendering`, `.memory`, `.graphics`, `.display`, `.device` | `Rendering`, `Memory`, `Graphics`, `Display`, `Device` | System section headings. The row labels inside are technical terms and stay in English |
| `extensions` | `WebGL extensions` | System, the expandable list |
| `copyReport`, `copied` | `Copy report`, `Copied` | System |
| `notReported` | `not reported by this browser` | System, figures the browser keeps to itself |
| `formPrototype` | `This is a prototype — the message was not sent.` | form without `action` |
| `formSent` | `Message sent. Thank you!` | form POST succeeded |
| `formFailed` | `Sending failed — please try again.` | form POST failed |
| `canvasLabel` | `3D room with {total} areas` | accessible name of the canvas |
| `zoomHint` | `[←][→][↑][↓] other screens (with [Ctrl/⌘] while typing), [Esc] back to the room` | bottom hint while zoomed into a screen |
| `flyHint` | `[W][A][S][D] fly, [Q][E] down / up, [Shift] slower, drag — look, wheel or pinch — forward / back, [0] whole room` | bottom hint while flying freely |
| `hintNoFly` | `[←][→] or mouse wheel — move, [1]–[{keys}] areas, [0] whole room, [Space] look closer, click a marker in the room` | the bottom hint when the scene sets `camera.freeFly: false` |
| `zoomBack` | `Back` | Back button on a zoomed-in screen |
| `videoHint` | `[Space] play or pause, [←][→] 5 s back or forward, [-][+] slower or faster, [Ctrl/⌘]+[←][→][↑][↓] other screens, [Esc] back to the room` | bottom hint while zoomed into a video screen |
| `hintTouch` | `tap a marker or a number to go there, tap a screen to look closer, drag to look around, pinch to move` | the bottom hint on a touchscreen |
| `hintNoFlyTouch` | `tap a marker or a number to go there, swipe for the next area, tap a screen to look closer` | the same when the scene sets `camera.freeFly: false` |
| `flyHintTouch` | `drag — look around, pinch — forward / back, two fingers — slide, tap a marker or a number to go there` | bottom hint while flying freely on a touchscreen |
| `walkHint` | `[W][A][S][D] walk, [Shift] run, [Space] jump, drag — look, click the room to look with the mouse, [1]–[{keys}] areas` | bottom hint while walking, in a scene with `camera.walk`, when the mouse is not captured |
| `walkHintLook` | `[W][A][S][D] walk, [Shift] run, [Space] jump, mouse — look, click — use what the cross is on, [Esc] free the mouse` | the same while the mouse is captured and the cross shows |
| `walkHintTouch` | `stick — walk, push it all the way to run, drag — look around, tap a marker or a number to go there` | the same on a touchscreen |
| `hintWalk` | as `hint`, ending `[W][A][S][D] walk` | bottom hint at a stop in a scene with `camera.walk` |
| `hintWalkTouch` | `tap a marker or a number to go there, tap a screen to look closer, drag to look around, push the stick to walk` | the same on a touchscreen |
| `walkStick` | `Walk` | what a screen reader calls the touch stick |
| `walkJump` | `Jump` | what a screen reader calls the jump button |
| `zoomHintTouch`, `videoHintTouch` | `the arrows open the other screens, tap outside the screen to go back to the room` | bottom hint while zoomed into a screen, or a video screen, on a touchscreen |
| `zoomLeft`, `zoomRight`, `zoomUp`, `zoomDown` | `Screen to the left`, `Screen to the right`, `Screen above`, `Screen below` | accessible names of the arrow buttons a zoomed-in screen shows on a touchscreen |
| `videoPlay`, `videoPause` | `Play`, `Pause` | the play/pause button of a zoomed-in video (label and tooltip) |
| `videoRestart`, `videoBack`, `videoForward` | `From the start`, `10 s back`, `10 s forward` | tooltips of the transport buttons |
| `videoSpeed` | `Speed` | label before the speed buttons (¼×, ½×, 1×, 2×) |
| `zoomScreen` | `Screen` | accessible name of an overlay whose screen has no `title` |
| `termHelp` | `commands: {commands}` | terminal `help` |
| `termUnknown` | `command not found: {cmd}` | terminal, unknown command |
| `termNoArea` | `no such area: {arg} (try a number or an id)` | terminal `goto` with a bad argument |
| `filterAll` | `All` | first chip of each dashboard filter |
| `filterSearch` | `Filter…` | dashboard search placeholder and label |
| `filterCount` | `{n} of {total}` | dashboard row count |

> **Note.** The loading screen can only use a scene's own `loading` text once that scene has loaded, in the 650 ms pause before the fly-in. While the files are still downloading it shows the default, because the app does not yet know which strings to use. `loadError` is never taken from the scene: a scene is stored only when it loads without errors, so the error screen always uses the default. Change it in `src/config/defaults.js` if you need another language there. `unsupported` and `unsupportedHint` follow the same rule as `loading`: the default is shown until the scene has loaded, then the scene's own text.

Set `lang` in `scene.json` to the language you translate to, so screen readers pronounce it correctly.
