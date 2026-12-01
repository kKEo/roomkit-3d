/**
 * Mouse look: in a scene visitors walk in, the mouse is captured (the browser's pointer lock) while they are on
 * foot. Moving it then looks around, a cross in the middle of the view stands in for the cursor, and a click acts
 * on what is under the cross. No DOM here, so the rule is tested in Node; src/ui/useInput.js does the capturing.
 */

/**
 * Whether the mouse should be captured in this state of the store: on foot in a walked scene, with a mouse, and
 * nothing open that needs the cursor (a screen zoomed into, the options, a question waiting for an answer).
 * Never in the editor.
 */
export function wantsMouseLook(state, { editing = false } = {}) {
  if (editing || !state.free || !state.scene?.camera?.walk || state.scene.camera.freeFly === false) return false;
  return !state.touch && !state.zoom && !state.optionsOpen && !state.confirm;
}

/** How far (px) the mouse may travel between press and release and still count as a click that captures it. */
export const CLICK_SLOP = 6;
