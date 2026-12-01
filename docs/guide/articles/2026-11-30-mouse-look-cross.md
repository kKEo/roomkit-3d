# On foot, the mouse looks around and a cross replaces the cursor

*Published 30 November 2026*

In a scene that is walked in, moving the mouse now turns your head without a button held, and a small cross in the middle of the view shows what a click will act on. Scenes that are flown in, touchscreens and the editor work as before.

## What changed for visitors

Open `?scene=walkabout` and press `W`.

- **The cursor goes and a cross appears.** Moving the mouse looks around; walking follows where you look.
- **The cross is the pointer.** Over a marker or a button in the room it turns into a ring, and a click acts on what it is on.
- **`Esc` gives the cursor back.** You can then use the buttons at the top, and still look around by dragging. A click on an empty part of the room hides the cursor again.
- **The cursor returns by itself** when you go to a stop, look closer at a screen or open the options.

Until now a walker had to hold the mouse button and drag to turn, which is one hand too many while the other is on `W A S D`.

## How it works

The browser's pointer lock captures the mouse. It hides the cursor and reports how far the mouse moved, with no edge of the screen to stop at.

- The movement goes into the same place a middle-button drag already wrote to, so turning needed no new camera code.
- The room's clickable things take their rays from the cursor's position. A captured mouse has no position, so while it is captured the rays are cast from the middle of the view.
- The room moves under the cross while the mouse is still, so what the cross is on is asked again ten times a second.
- After `Esc`, keys do not capture the mouse again; only a click does. A visitor who wants the cursor keeps it while walking on.

## What was checked

A scripted Chromium walked the `walkabout` scene:

| Step | Result |
| --- | --- |
| `W` at a stop | the mouse is captured and the cross shows |
| Mouse 200 px to the right | the view turns 0.8 rad to the right |
| The lock is let go, then `W` | walking, cursor still free |
| A drag in the room | the view turns, the mouse is not captured |
| A click on an empty wall | captured again |
| The cross on another stop's marker | the cross is a ring |
| A click there | the camera flies to that stop and the cursor is back |
| `W` in a scene that is flown in | no capture, no cross |

Two things were not checked by the script: the browser's own `Esc` cannot be pressed from one, so the lock was let go from code instead; and only Chromium was run. Firefox and Safari have the same pointer lock, and where a browser refuses to capture on a key press, a click in the room does it.

## For scene authors

Nothing to set. Every scene with `camera.walk` gets mouse look. The two hint lines are the ui strings `walkHint` and `walkHintLook` ([UI strings](../operator/reference/ui-strings.md)). The details are under "Mouse look" on [Navigation and the camera](../operator/internals/camera.md#mouse-look).
