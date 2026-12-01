import { create } from 'zustand';
import { reducedMotion } from '../lib/env.js';
import { resetSessions, screensOf } from '../scene/screenState.js';
import { firstScreen, moveScreen } from '../lib/screenOrder.js';
import { feeds } from '../data/feeds.js';
import { runAction, openLink } from '../actions/registry.js';
import { loadGfx, saveGfx, GFX_DEFAULTS } from '../lib/gfx.js';
import { resetShared } from '../net/shared.js';
import { isMet } from '../net/condition.js';

const setHash = id => {
  try { history.replaceState(null, '', location.pathname + location.search + (id == null ? '' : '#' + id)); } catch { /* sandboxed or not a browser */ }
};
const setCursor = c => { if (typeof document !== 'undefined') document.body.style.cursor = c; };

/**
 * React-facing state. Per-frame values (camera pose, smoothed mouse,
 * transition progress) live in `runtime` so they don't re-render React.
 *
 * POIs are referred to by `id`, never by position in the list, so the list can be
 * reordered or replaced (an editor, a hot reload) without the selection going stale.
 * Navigation accepts an id, an index (wrapping; negative = overview) or null (overview).
 */
export const useStore = create((set, get) => ({
  status: 'loading', // loading | ready | error
  error: null,
  scene: null,
  pois: [],
  current: null,   // id of the POI the camera is at / flying to; null = the room overview
  shown: null,     // id of the POI whose panel is visible
  hover: null,     // id of the hovered marker
  started: false,
  panelCollapsed: false,
  markersVisible: true,
  optionsOpen: false,
  optionsTab: 'general', // general | camera | system
  settings: { ease: 'quint', parallax: 0.8, warp: 12 }, // camera settings, reset from each scene's effects
  gfx: loadGfx(),  // rendering preferences of this browser, see src/lib/gfx.js
  nav: null,       // { id (null = overview), duration, nonce } — consumed by CameraRig
  zoom: null,      // { key, poi (id), center, normal, up, w, h, screen } — screen the camera is zoomed into
  zoomReturn: null, // { current, shown, free } from before the zoom: what exitZoom restores (the camera pose is CameraRig's)
  afterZoom: null, // { free: true } while the camera flies back from a screen to resume free flight on arrival
  free: false,     // the visitor is flying the camera by hand (WASD, a drag, touch gestures); any navigation ends it
  touch: false,    // the visitor's last press was a finger: touch hints and controls show (the viewer only; see setTouch)
  mouseLook: false, // the mouse is captured: it looks around and a cross stands in for the cursor (src/lib/mouseLook.js)
  aim: false,      // something a click would act on is under the pointer (the cross turns into a ring)
  notice: null,    // { text, nonce }: a short line the viewer shows for a few seconds (a locked stop, a reset)
  confirm: null,   // an `openUrl` action waiting for the visitor's yes (the same object the scene binds, so a prefab can tell it is its own)
  /**
   * The editor's hold on the preview; null in the viewer. `{ mode: 'preview' | 'select', tool: 'move' | 'rotate', selected,
   * part, hovered, hidden, locked, frame(key), transform(key, { position?, rotation? }) }`: in select mode a click picks the object
   * under the pointer (its tree key, src/editor/tree.js) instead of zooming or running its actions; hidden objects are not
   * drawn, locked ones let the click through to what is behind; the selected object gets move or rotate handles
   * (src/scene/Gizmo.jsx), whose result `transform` writes into the files (false when it could not). `part` is the hotspot of
   * the selected object's screen the inspector shows (a click on a screen in select mode sets it), outlined in the room.
   */
  edit: null,

  /** Index of a POI id in `pois`, or -1. */
  indexOf: id => get().pois.findIndex(p => p.id === id),
  /** The id a navigation target means: an id (unknown ids and the overview give null) or a wrapping index. */
  resolve: target => {
    const { pois } = get();
    if (typeof target === 'number') return target < 0 || !pois.length ? null : pois[((target % pois.length) + pois.length) % pois.length].id;
    return pois.some(p => p.id === target) ? target : null;
  },

  /**
   * Install a loaded scene. A different scene starts fresh; the same scene again (a reload
   * while editing) keeps the visitor where they were, as far as its POIs still exist.
   */
  setLoaded: (scene, pois) => {
    const prev = get();
    const fresh = prev.scene?.name !== scene.name;
    if (fresh) { resetSessions(); feeds.prune(); resetShared(); }
    const keep = id => (!fresh && pois.some(p => p.id === id) ? id : null);
    set({
      status: 'ready', error: null, scene, pois,
      current: keep(prev.current), shown: keep(prev.shown), hover: null, zoom: null, zoomReturn: null, afterZoom: null, free: !fresh && prev.free,
      nav: fresh ? null : prev.nav,
      markersVisible: fresh ? scene.effects.markers : prev.markersVisible,
      settings: fresh ? {
        ease: scene.effects.ease,
        parallax: reducedMotion ? 0 : scene.effects.parallax,
        warp: reducedMotion ? 0 : scene.effects.warp,
      } : prev.settings,
    });
  },
  setError: error => set({ status: 'error', error }),

  /** Fly to a POI (id or index), or to the whole-room overview with null / a negative index. */
  goTo: (target, duration) => {
    const { pois, current, shown, nav } = get();
    if (!pois.length) return;
    const id = get().resolve(target);
    // a stop with a lock that is still shut: say so and stay
    const poi = id == null ? null : pois.find(p => p.id === id);
    if (poi?.lock && !isMet(poi.lock)) { get().notify(poi.lock.message ?? get().scene?.ui?.locked); return; }
    // already there: nothing to do, unless zoomed into a screen, when "go to this POI" means its own view
    if (id === current && (id == null ? nav : shown === id) && !get().zoom) return;
    set({ current: id, shown: null, started: true, zoom: null, zoomReturn: null, afterZoom: null, free: false, confirm: null, nav: { id, duration, nonce: (nav?.nonce || 0) + 1 } });
    setHash(id);
  },
  /** Fly to a fixed pose (`camera.start` given as a pose): like the overview, no POI, no panel, no hash. */
  openAt: (view, duration) => {
    const { nav } = get();
    set({ current: null, shown: null, started: true, zoom: null, zoomReturn: null, afterZoom: null, free: false, confirm: null, nav: { id: null, view, duration, nonce: (nav?.nonce || 0) + 1 } });
    setHash(null);
  },
  /** Take the camera by hand: leaves the current POI (and any flight to it) where the camera is now. */
  freeFly: () => {
    if (get().free || get().zoom || get().scene?.camera?.freeFly === false) return;
    set({ free: true, current: null, shown: null, nav: null, started: true });
    setHash(null);
  },
  /**
   * Whether the visitor is using a touchscreen (their last press was a finger) or a mouse: picks the hints and shows
   * the touch controls, through the `touch` class on <html>. Only the viewer calls it; the editor leaves it off.
   */
  setTouch: on => {
    on = !!on;
    runtime.touch = on;
    if (get().touch === on) return;
    set({ touch: on });
    if (typeof document !== 'undefined') document.documentElement.classList.toggle('touch', on);
  },
  /** The browser captured the mouse, or let it go (src/ui/useInput.js). */
  setMouseLook: on => { on = !!on; if (get().mouseLook !== on) set({ mouseLook: on }); },
  /** Whether something a click would act on is under the pointer (`pointing`, src/scene/core.js). */
  setAim: on => { on = !!on; if (get().aim !== on) set({ aim: on }); },
  home: () => get().goTo(null),
  next: () => get().goTo(get().indexOf(get().current) + 1),
  prev: () => { const i = get().indexOf(get().current); get().goTo(i <= 0 ? get().pois.length - 1 : i - 1); },
  /** Show a short line for a few seconds (src/ui/Overlays.jsx › Notice). */
  notify: text => { if (text) set(s => ({ notice: { text: String(text), nonce: (s.notice?.nonce ?? 0) + 1 } })); },
  showPanel: id => set({ shown: id }),
  setHover: id => set({ hover: id }),
  togglePanel: () => set(s => ({ panelCollapsed: !s.panelCollapsed })),
  toggleMarkers: () => {
    // hidden markers can't receive pointer-out, so drop any hover they held
    if (get().markersVisible) setCursor('');
    set(s => ({ markersVisible: !s.markersVisible, hover: null }));
  },
  /**
   * Zoom into a screen (its zoom record) from wherever the visitor is: a POI, mid-flight or free flight. The
   * camera flies straight to the screen (CameraRig). The screen's POI becomes the current one meanwhile
   * (top bar, #hash, Space), and where the visitor came from is kept in `zoomReturn`, so leaving the screen
   * takes them back there, not to the POI's view. Moving between screens while zoomed keeps that origin.
   */
  zoomTo: rec => {
    const { zoom, current, shown, free } = get();
    if (zoom?.key === rec.key) return;
    setCursor('');
    const zoomReturn = zoom ? get().zoomReturn : { current, shown, free };
    set({
      zoom: rec, zoomReturn, hover: null, optionsOpen: false, free: false, confirm: null,
      ...(rec.poi != null ? { current: rec.poi, shown: rec.poi, started: true } : {}),
    });
    if (rec.poi != null && rec.poi !== current) setHash(rec.poi);
  },
  /** Leave the zoomed screen: back to where the visitor was (`zoomReturn`); free flight resumes once the camera is back (`afterZoom`). */
  exitZoom: () => {
    const { zoom, zoomReturn } = get();
    if (!zoom) return;
    const back = zoomReturn ?? {};
    set({
      zoom: null, zoomReturn: null, afterZoom: back.free ? { free: true } : null,
      ...(zoomReturn ? { current: back.current, shown: back.shown ?? back.current } : {}),
    });
    if (zoomReturn) setHash(back.current);
  },
  /** CameraRig takes what to restore once the camera is back from a screen (and clears it). */
  takeAfterZoom: () => { const a = get().afterZoom; if (a) set({ afterZoom: null }); return a; },
  /** Zoom into the top-left screen of the current POI (Space); nothing while flying, zoomed or in transit. */
  zoomIn: () => {
    const { current, shown, zoom, free, pois } = get();
    if (zoom || free || current == null || shown !== current) return;
    const rec = firstScreen(screensOf(current), pois.find(p => p.id === current)?.camera);
    if (rec) get().zoomTo(rec);
  },
  /**
   * While zoomed, move to the neighbouring screen of the same POI in `dir` ("left" | "right" | "up" | "down"),
   * as the screens are laid out on the wall seen from the POI; at the edge of the wall nothing happens.
   */
  zoomMove: dir => {
    const { zoom, pois } = get();
    if (!zoom) return;
    const rec = moveScreen(screensOf(zoom.poi), pois.find(p => p.id === zoom.poi)?.camera, zoom.key, dir);
    if (rec) get().zoomTo(rec);
  },
  toggleOptions: () => set(s => ({ optionsOpen: !s.optionsOpen })),
  setOptionsTab: tab => set({ optionsTab: tab }),
  setSetting: (k, v) => set(s => ({ settings: { ...s.settings, [k]: v } })),
  /** Change a rendering preference and remember it in this browser. */
  setGfx: (k, v) => { set(s => ({ gfx: { ...s.gfx, [k]: v } })); saveGfx(get().gfx); },
  resetGfx: () => { set({ gfx: { ...GFX_DEFAULTS } }); saveGfx(get().gfx); },
  /** Ask before following an `openUrl` action; `acceptConfirm` follows it, `cancelConfirm` drops it. */
  askConfirm: action => set({ confirm: action }),
  cancelConfirm: () => set({ confirm: null }),
  acceptConfirm: () => { const a = get().confirm; if (!a) return; set({ confirm: null }); openLink(a); },
  /** Run a config action ({ type: 'goTo' | 'zoom' | 'openUrl' | 'togglePanel' | 'emit', … }); see src/actions/registry.js. */
  dispatch: action => runAction(action, get()),
  /** Change the editor's hold on the preview (see `edit`); nothing in the viewer. */
  setEdit: patch => { if (get().edit) set(s => ({ edit: { ...s.edit, ...patch } })); },
}));

/** Object3D of each placed object by its tree key, while the editor is open: the selection box measures them. */
export const editGroups = new Map();
/** Screen meshes of placed objects by `<tree key>#<screen id>`, while the editor is open: the chosen screen is outlined. */
export const editScreens = new Map();

export const runtime = {
  mouse: { x: 0, y: 0 },        // target, -1..1
  press: null,                  // { x, y } where the mouse button last went down in the room, for telling a click from a drag
  ms: { x: 0, y: 0 },           // smoothed
  touch: false,
  camPos: [0, 0, 0],
  camDir: [0, 0, -1],
  camera: null,                 // set by CameraRig, read by DOM overlays
  pose: { position: [0, 0, 0], target: [0, 0, 0] }, // the camera's base pose (no parallax or bob), set by CameraRig every frame; the editor reads it
  view: { left: 0, top: 0, width: 0, height: 0 }, // the canvas rectangle on the page, set by CameraRig
  time: 0,
  progress: 0,
  transiting: false,
  arrived: 0,                   // the `nonce` of the last navigation the camera has finished flying to, set by CameraRig
  still: false,                 // still mode (`?still`): the camera stands where it is put, no sway; see src/lib/still.js
  zoomReady: false,             // camera has arrived in front of the zoomed screen
  gl: null,                     // the WebGLRenderer, set by Telemetry, read by Options → System
  glAttrs: null,                // { antialias, power } the WebGL context was created with, set by the Viewer
  stats: null,                  // live rendering figures while the probe runs, see src/scene/Telemetry.jsx
  // free-fly input: held key codes, Shift, pending look (px) and wheel delta (`dolly` along the gaze, `slide` sideways); `touch` is what the fingers did since the
  // last frame, in px: a one-finger drag (look), a two-finger drag (pan) and a pinch (positive = apart), src/lib/touch.js
  // on foot (a scene with `camera.walk`) `slow` (Shift) runs, `jump` asks for a jump and `stick` is the touch stick, each −1…1 with y forward
  fly: { keys: new Set(), slow: false, look: { x: 0, y: 0 }, dolly: 0, slide: 0, jump: false, stick: { x: 0, y: 0 }, touch: { look: { x: 0, y: 0 }, pan: { x: 0, y: 0 }, pinch: 0 } },
  walk: { grounded: false, on: null }, // on foot: whether the body stands, and the solid under its feet (null on the floor), set by CameraRig
};

/** The canvas rectangle the overlays project into; the whole window until the first frame. */
export function viewRect() {
  return runtime.view.width ? runtime.view : { left: 0, top: 0, width: innerWidth, height: innerHeight };
}
