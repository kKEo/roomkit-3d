import { describe, it, expect } from 'vitest';
import { wantsMouseLook, CLICK_SLOP } from '../src/lib/mouseLook.js';
import { SCENE_DEFAULTS } from '../src/config/defaults.js';

// on foot in a walked scene, with a mouse, nothing open
const onFoot = { free: true, touch: false, zoom: null, optionsOpen: false, confirm: null, scene: { camera: { walk: { engine: 'builtin', eye: 1.6 }, freeFly: true } } };

describe('wantsMouseLook', () => {
  it('captures the mouse on foot in a walked scene', () => {
    expect(wantsMouseLook(onFoot)).toBe(true);
  });

  it('does not at a stop, or while a flight is under way', () => {
    expect(wantsMouseLook({ ...onFoot, free: false })).toBe(false);
  });

  it('does not in a scene that is flown in, or one where the camera cannot be taken by hand', () => {
    expect(wantsMouseLook({ ...onFoot, scene: { camera: { walk: null, freeFly: true } } })).toBe(false);
    expect(wantsMouseLook({ ...onFoot, scene: { camera: { ...onFoot.scene.camera, freeFly: false } } })).toBe(false);
    expect(wantsMouseLook({ ...onFoot, scene: null })).toBe(false);
  });

  it('gives the cursor back to whatever needs it', () => {
    expect(wantsMouseLook({ ...onFoot, zoom: { key: 'screen' } })).toBe(false);
    expect(wantsMouseLook({ ...onFoot, optionsOpen: true })).toBe(false);
    expect(wantsMouseLook({ ...onFoot, confirm: { type: 'openUrl' } })).toBe(false);
  });

  it('never on a touchscreen or in the editor', () => {
    expect(wantsMouseLook({ ...onFoot, touch: true })).toBe(false);
    expect(wantsMouseLook(onFoot, { editing: true })).toBe(false);
  });

  it('tells a click from a drag by a few pixels', () => {
    expect(CLICK_SLOP).toBeGreaterThan(2);
    expect(CLICK_SLOP).toBeLessThan(12);
  });

  it('has a hint for each state of the mouse', () => {
    expect(SCENE_DEFAULTS.ui.walkHintLook).toMatch(/\[Esc\]/);
    expect(SCENE_DEFAULTS.ui.walkHint).toMatch(/click/);
  });
});
