# Using the room: moving around

This page is what your visitors can do, and the addresses you can share to send them straight to a spot. Read it before you write instructions for your own visitors.

## Moving between points of interest

The room opens with a view of all of it from above. From there, `→` goes to stop 1 and `←` to the last stop.

![Stop 02 Projects: the top bar with the current stop highlighted, the text panel on the right, the floating diamond above the frames, and the minimap bottom-left](images/projects.png)

*What visitors see at a stop. Top: the bar with every stop; right: the panel; bottom-left: the map; above the object: its diamond.*

| To… | Do this |
| --- | --- |
| Go to the next or previous stop | Press `→` / `←` (or `↓` / `↑`), or scroll the mouse wheel (two fingers on a touchpad). On a phone or tablet, tap the stop's number in the top bar |
| Jump to a stop | Press its number key `1`–`9`, click (or tap) it in the top bar, or click its label or floating diamond in the room |
| See the whole room | Press `0` or click the logo in the top-left corner. The camera rises above the room and looks into it from the front, like a model with the roof off |
| Hide or show the text panel | Press `H` or click the panel button in the top bar |
| Hide or show the floating diamonds | Press `M` or click the diamond button in the top bar |
| Go to a locked stop (dimmed in the top bar, with ⊘ instead of its number) | You cannot yet: the camera stays and a line says what keeps it shut. Solve what it asks for, and the stop opens for everyone in the room |
| Change the picture quality, the camera's feel, or see technical details | Click the **Options** button (the sliders) at the right end of the top bar. See [Options](#options) below |

### In a shared room

When a scene is a shared event, the number at the top right says how many people are in it, and what one visitor changes, everyone sees: a switch, a dial, a door. Some objects react to where people stand: a wardrobe or a server rack opens while **anyone** is at its stop, and a pressure plate stays down only while someone stands on it. In a scene you walk in, that means walking onto it. In an escape room this is how a door can need two people at once.

## Options

The **Options** button at the right end of the top bar opens a panel with three tabs. `Esc` closes it.

**General** sets how the room is drawn on this computer. These choices are saved in the browser, so they stay after a reload and apply to every room.

| Option | What it does |
| --- | --- |
| Render resolution | **Auto** draws at the screen's sharpness, up to 2×. A lower percentage draws fewer pixels and is much lighter on a slow graphics chip, at the cost of a softer picture |
| Frame rate limit | Caps the frames per second at 120, 60 or 30. A lower limit saves battery and keeps a laptop cooler; **Unlimited** follows the display |
| Dust particles | All, half or none of the floating specks |
| GPU preference | On computers with two graphics chips, asks for the fast one or the battery-saving one |
| Smooth edges (antialiasing) | Smooths jagged edges; turning it off is faster on weak hardware |
| Show performance overlay | A small box in the top-left corner with the frame rate, frame time, CPU and GPU time and a graph of recent frames |
| Restore defaults | Puts every General option back |

GPU preference and smooth edges only change when the page is loaded again: the panel says so and offers a **Reload now** button.

**Camera** holds the transition curve (with a graph of its shape), the parallax amount and the warp amount.

![The camera tab of Options: a transition-curve dropdown with its graph, and sliders for parallax and warp](images/settings.png)

*The Camera tab of Options.*

**System** shows what the room costs to draw and what it runs on, updated four times a second:

- **Rendering:** frames per second, average and worst frame time, CPU time per frame, how busy the page's main thread is with drawing, GPU time per frame, long pauses in the last 10 seconds, and what is drawn (draw calls, triangles, objects, shaders), with a graph of recent frame times (dashed lines at 60 and 30 fps; taller bars are slower frames).
- **Memory:** the page's JavaScript memory, roughly how much memory the device has, and how many shapes and textures are on the graphics chip.
- **Graphics, Display, Device:** the graphics chip and its limits, the screen and canvas sizes, the number of processor threads, the browser and the network.

Some browsers keep some of these figures to themselves (GPU time, long pauses and memory are mostly reported by Chrome and Edge only); the panel then says *not reported by this browser*. **Copy report** puts everything on the clipboard as text, ready to paste into a bug report.

## Using a screen up close

Screens, monitors and pictures that belong to a stop can be clicked. The pointer turns into a hand and the screen brightens when you hover over one.

| To… | Do this |
| --- | --- |
| Step up to a screen | Click it, or press `Space` once you have arrived at a stop to step up to its first screen (the top-left one). A screen of another stop works the same: one click flies you straight to it, and that stop is shown in the top bar while you are up close |
| Switch to the screen next to it | Press the arrow key pointing at it: `→` `←` along a row, `↑` `↓` between rows. At the end of a row or column nothing happens. When the screen uses the arrows itself (a video seeks with `←` `→`, a text box moves its cursor, the console browses its history), hold `Ctrl` (`⌘` on a Mac) with the arrow to move to the neighbouring screen anyway. You can also click the neighbouring screen at the edge of the view. On a touchscreen, arrow buttons next to **← Back** do the same: one for each side that has a screen |
| Use it | Type commands, filter a table or fill in a form, depending on the screen (see [Objects you can place](objects.md#screens-you-can-use)) |
| Step back | Press `Esc`, click **← Back** in the screen's corner, or click anywhere outside the screen. The camera returns to exactly where it was when you stepped up, wherever that was: a stop, part-way through a flight, or flying freely, in which case you are flying again |

![Up close to the CONSOLE screen of the control desk: a full-width terminal with the commands status and uptime typed and answered, and a Back button with Esc in the corner](images/terminal.png)

*Up close to a terminal screen. The hint at the bottom changes to "Esc back to the room", and the Back button sits in the screen's corner.*

While you are up close, the text panel and the diamonds are switched off, and the arrow keys only move between the screens of the same stop, the way they are arranged on the wall (not while you are typing in one), so typing never moves the camera. Clicking a stop in the top bar still takes you there.

On a touchscreen, stepping up to a screen with a text box does not open the keyboard by itself; tap the box when you want to type.

## Flying freely

Visitors with a keyboard and a mouse or touchpad can also leave the stops and fly the camera themselves, like in a 3D editor. Pressing a fly key, dragging across the room or pinching on a touchpad starts it; the text panel closes and the bottom hint lists the keys.

| To… | Do this |
| --- | --- |
| Fly forward, back, left or right | Hold `W`, `S`, `A` or `D`. Forward goes where you look, so looking down and pressing `W` dives |
| Fly straight down or up | Hold `Q` or `E` |
| Fly slower, for fine positioning | Hold `Shift` as well (a third of the speed) |
| Look around | Drag across the room with the mouse, or press and drag on a touchpad. The room follows the pointer, as when you drag a map: drag right to see what is on the left. (Dragging with the middle mouse button turns the view the other way, like turning your head) |
| Slide forward or back | Scroll the mouse wheel, or on a touchpad scroll with two fingers or pinch: fingers apart goes forward, together goes back |
| Slide sideways | On a touchpad, scroll sideways with two fingers |
| Stop flying | Go to any stop the usual way: an arrow key, a number key, `0`, a click on a diamond, a label or the top bar. The camera flies there from wherever you are |

The keys sit where `W`, `A`, `S`, `D`, `Q` and `E` are on an English keyboard, whatever the layout (on a French keyboard that is `Z`, `Q`, `S`, `D`, `A`, `E`). Walls, pillars, the floor and the ceiling stop you: the camera slides along them rather than passing through, so you stay in the room (starting from the whole-room view outside, you can fly in, but not back out). Free flying is off while you are up close to a screen. A room's author can also switch it off altogether (see [Export a scene or a site](editor.md#export-a-scene-or-a-site)); the bottom hint then does not mention the fly keys, and a drag left or right goes to the next or previous stop instead.

### On a phone or tablet

Fingers fly the camera. The first drag starts it, the text panel closes, and the hint at the bottom says what fingers do (on a phone the hint shows whenever the panel is not in its place).

| To… | Do this |
| --- | --- |
| Look around | Drag with one finger. The room follows your finger, as when you drag a map: drag right to see what is on the left |
| Move forward or back | Spread two fingers apart to go forward, pinch them together to go back |
| Slide sideways, up or down | Drag with two fingers; again the room follows them |
| Go to a stop, or use a screen | Tap it, as you would click it. A short tap never starts flying |
| Stop flying | Tap a number in the top bar, a diamond or a label, or the logo for the whole room |
| Fill the whole screen with the room | Tap the full screen button (the four corners) in the top-right corner; tap it again to leave. An iPhone's browser cannot do this, so the button is not there |

Where a room's author has switched free flying off, a swipe left or right goes to the next or previous stop instead.

On a laptop with a touchscreen both work: the hints follow whichever you used last, the finger or the mouse.

## Walking

Some scenes are walked in instead of flown through. In those, the same keys put you on your feet: you stay at eye height, walls and furniture stop you, and you can jump. The example scene `walkabout` is one.

| To… | Do this |
| --- | --- |
| Walk | `W` `A` `S` `D` |
| Run | hold `Shift` |
| Jump | `Space` |
| Look around | move the mouse |
| Use something in the room | point the cross at it and click |
| Get the cursor back | `Esc` |
| Go back to a stop | a number key, an arrow key, or a click on a marker |

When you start walking, the cursor disappears and a small cross appears in the middle of the view. Moving the mouse now turns your head, with no button held.

- The cross shows what a click will act on. It turns into a ring over a marker or a button in the room.
- `Esc` gives the cursor back, for the buttons at the top of the page. You can still look around by dragging. Click an empty part of the room to hide the cursor again.
- Going to a stop, looking closer at a screen and opening the options give the cursor back by themselves.
- If your browser does not hide the cursor when you start walking, click the room once.

- You walk onto anything up to about knee height (30 cm) without jumping, and you can jump onto things up to about 80 cm.
- A locked doorway stops you until its lock opens.
- On a phone or tablet a stick appears at the bottom left and a jump button at the bottom right. Push the stick to walk, all the way to run.
- In a shared room the others see you as a person on a segway, in your colour, that rolls and jumps as you do. It leans forward while you go forward and back while you go backward. You can walk through each other.

Whether a scene is walked in is set by the person who made it, with `camera.walk` in `scene.json`.

## The view and the map

Moving the mouse tilts the view a little, so the room feels deep (not while flying freely). On phones and tablets the view drifts slowly on its own instead.

The small map in the bottom-left corner shows the room from above: the dots are the stops, the bright one is where you are, and the cone shows where the camera is looking.

## Sharing a link to a spot

Every stop has an address. Add `#` and the stop's `id` to the site address:

| Address | Opens |
| --- | --- |
| `https://your-site/` | the default room, seen whole from above |
| `https://your-site/#contact` | the default room, at the stop whose `id` is `contact` |
| `https://your-site/?scene=gallery` | the room called `gallery` |
| `https://your-site/?scene=gallery#screening` | the `gallery` room, at its `screening` stop |

The address bar updates as visitors move, so they can copy it to share where they are.

> **Note.** People who ask their computer to reduce motion get short, plain transitions with no parallax. That is on purpose.
