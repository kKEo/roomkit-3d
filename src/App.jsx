import { Component, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useStore, runtime } from './state/store.js';
import { loadScene } from './config/loadScene.js';
import { Experience } from './scene/Experience.jsx';
import { Header } from './ui/Header.jsx';
import { Panel } from './ui/Panel.jsx';
import { Minimap } from './ui/Minimap.jsx';
import { Labels } from './ui/Labels.jsx';
import { Options } from './ui/Options.jsx';
import { ScreenOverlay } from './ui/ScreenOverlay.jsx';
import { Confirm, Hint, Loader, Notice, Progress } from './ui/Overlays.jsx';
import { WalkPad } from './ui/WalkPad.jsx';
import { Crosshair } from './ui/Crosshair.jsx';
import { wantsMouseLook, CLICK_SLOP } from './lib/mouseLook.js';
import { PerfHud } from './ui/PerfHud.jsx';
import { AvatarLabels } from './ui/AvatarLabels.jsx';
import { startSync, useSync } from './net/sync.js';
import { useInput, poiIdFromHash } from './ui/useInput.js';
import { applyTheme } from './ui/theme.js';
import { reducedMotion, hasWebGL2 } from './lib/env.js';
import { fmt } from './lib/text.js';
import { dprOf } from './lib/gfx.js';
import { installStill, stillFailed } from './ui/stillRig.js';
import { installPlay, playFailed } from './ui/playRig.js';

/** Turns a failed WebGL context (e.g. a blocklisted GPU) into the "unsupported" screen; other errors pass on. */
class WebGLBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { if (/webgl/i.test(error?.message)) this.props.onFail(); }
  render() {
    const { error } = this.state;
    if (error && !/webgl/i.test(error.message)) throw error;
    return error ? null : this.props.children;
  }
}

/**
 * The room and its overlays, rendering whatever scene is in the store. Used by the viewer (`App`)
 * and by the editor, which installs scenes itself; the first time the store turns `ready` it
 * flies the camera in from the intro pose.
 *
 * With `still` (`{ view }`, from `?still` in the address; src/lib/still.js) it shows the room alone, from that
 * view, at once: no fly-in, no overlays, no keys. The editor never passes it.
 */
export function Viewer({ still = null, play = null }) {
  const status = useStore(s => s.status);
  const scene = useStore(s => s.scene);
  const total = useStore(s => s.pois.length);
  const [webgl, setWebgl] = useState(hasWebGL2);
  const live = status === 'ready' && webgl;
  const [intro, setIntro] = useState(false);
  const introDone = useRef(false);
  const stage = useRef(null);
  const gfx = useStore(s => s.gfx);
  const inEvent = useSync(s => s.active);
  // antialias and the GPU preference only take effect in a new WebGL context: keep the ones it was made with
  const [glAttrs] = useState(() => ({ antialias: gfx.antialias, powerPreference: gfx.power }));
  useEffect(() => { runtime.glAttrs = { antialias: glAttrs.antialias, power: glAttrs.powerPreference }; }, [glAttrs]);

  // fly in from outside the room once the first frames are up
  useEffect(() => {
    if (!live || introDone.current) return;
    introDone.current = true;
    if (still) { installStill(still); return; }
    if (play) installPlay(play);
    const t = setTimeout(() => {
      setIntro(true);
      const st = useStore.getState();
      // the #poi in the address wins; then camera.start (a POI id or a fixed pose); then the whole-room view
      const hash = poiIdFromHash(), start = st.scene.camera.start, dur = reducedMotion ? 500 : st.scene.camera.intro.duration;
      if (hash == null && start && typeof start === 'object') st.openAt(start, dur);
      else st.goTo(hash ?? start ?? null, dur);
    }, reducedMotion ? 100 : 650);
    return () => clearTimeout(t);
  }, [live, still, play]);
  // a browser that cannot draw the room has nothing to take a picture of
  useEffect(() => { if (still && !webgl) stillFailed(['this browser cannot show the room: WebGL 2 is missing or turned off']); }, [still, webgl]);

  useInput(stage, live && !still);

  const far = scene ? Math.max(140, 3 * Math.max(scene.room.width, scene.room.depth)) : 140;
  return (
    <>
      <div id="stage" ref={stage}>
        {live && (
          <WebGLBoundary onFail={() => setWebgl(false)}>
            <Canvas
              flat
              linear
              dpr={dprOf(gfx)}
              frameloop={gfx.fps ? 'never' : 'always'}
              gl={glAttrs}
              camera={{ fov: scene.camera.fov, near: 0.05, far, position: scene.camera.intro.position }}
              aria-label={fmt(scene.ui.canvasLabel, { total })}
              onPointerMissed={e => {
                const st = useStore.getState();
                if (st.edit?.mode === 'select') st.setEdit({ selected: null });
                else if (wantsMouseLook(st) && !st.mouseLook) {
                  // on foot, a click on nothing (not the end of a drag) captures the mouse: src/ui/useInput.js
                  const p = runtime.press;
                  if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) <= CLICK_SLOP) stage.current?.dispatchEvent(new Event('roomkit:capture'));
                } else st.exitZoom();
              }}
            >
              <Experience />
            </Canvas>
          </WebGLBoundary>
        )}
      </div>
      <div className="fx" aria-hidden="true" />
      {live && !still && (
        <>
          <Progress />
          <Labels />
          {inEvent && <AvatarLabels />}
          <ScreenOverlay />
          <Header />
          <Panel />
          <Options />
          <PerfHud />
          <Minimap />
          <Hint />
          <WalkPad />
          <Crosshair />
          <Confirm />
          <Notice />
        </>
      )}
      <Loader done={(intro || (!!still && live)) && webgl} unsupported={!webgl} />
    </>
  );
}

/** The published viewer: loads the scene named in the URL and shows it; `still` is still mode (see `Viewer`). */
export function App({ still = null, play = null }) {
  useEffect(() => {
    loadScene()
      .then(({ scene, pois }) => {
        applyTheme(scene);
        // a still picture: no dust, every frame drawn, nothing swaying, and nobody else in the room
        if (still) useStore.setState(s => ({ gfx: { ...s.gfx, particles: 0, fps: 0 }, panelCollapsed: true }));
        useStore.getState().setLoaded(scene, pois);
        if (still) useStore.setState(s => ({ settings: { ...s.settings, parallax: 0, warp: 0 } })); else startSync(scene);
      })
      .catch(err => { console.error(err); useStore.getState().setError(err); if (still) stillFailed(err.lines ?? [String(err.message ?? err)]); if (play) playFailed(err.lines ?? [String(err.message ?? err)]); });
  }, [still, play]);
  return <Viewer still={still} play={play} />;
}
