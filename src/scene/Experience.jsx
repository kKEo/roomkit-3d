import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store.js';
import { WorldContext, PoiContext } from './core.js';
import { createMaterials } from './materials/hatch.js';
import { createRain } from './rain.js';
import { Room } from './Room.jsx';
import { Particles } from './Particles.jsx';
import { CameraRig } from './CameraRig.jsx';
import { Telemetry } from './Telemetry.jsx';
import { Markers } from './Markers.jsx';
import { PlacedObject } from '../prefabs/index.jsx';
import { EditMarks } from './EditMarks.jsx';
import { Avatars } from './Avatars.jsx';
import { useHeld } from '../net/held.js';

// the editor's move / rotate handles, in a chunk of their own that only the editor loads
const Gizmo = lazy(() => import('./Gizmo.jsx').then(m => ({ default: m.Gizmo })));

/** Shader time + Matrix-rain refresh (captioned with the current POI). */
function Ticker({ world }) {
  const acc = useRef(0);
  useFrame(({ clock }, dt) => {
    world.mats.shared.uTime.value = clock.elapsedTime;
    acc.current += dt;
    if (acc.current < 0.055) return;
    acc.current = 0;
    const { pois, current } = useStore.getState();
    const poi = pois.find(p => p.id === current);
    world.rain.step(poi ? poi.screenLabel ?? poi.label.toLowerCase() : '');
  });
  return null;
}

function PoiObjects({ poi }) {
  // in an event a stop is in focus for everyone while anyone has its panel open, so its doors open for all
  const active = useHeld(`poi:${poi.id}`, useStore(s => s.shown === poi.id));
  const hovered = useStore(s => s.hover === poi.id);
  return (
    <PoiContext.Provider value={poi.id}>
      {poi.objects.map((o, i) => <PlacedObject key={i} slot={i} object={o} active={active} hovered={hovered} editKey={`${poi.file}:${i}`} />)}
    </PoiContext.Provider>
  );
}

/**
 * While the mouse is captured (src/lib/mouseLook.js) it has no place on the page, so hover and click are cast from
 * the middle of the view, where the cross is. The room moves under the cross as the visitor walks, so what is
 * hovered is asked again a few times a second, not only when the mouse moves.
 */
function AimAtCentre() {
  const on = useStore(s => s.mouseLook);
  const events = useThree(s => s.events);
  const setEvents = useThree(s => s.setEvents);
  const n = useRef(0);
  useEffect(() => {
    if (!on) return undefined;
    const compute = events.compute;
    setEvents({ compute: (event, state) => { state.pointer.set(0, 0); state.raycaster.setFromCamera(state.pointer, state.camera); } });
    return () => setEvents({ compute });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, setEvents]);
  useFrame(() => { if (on && ++n.current % 6 === 0) events.update?.(); });
  return null;
}

export function Experience() {
  const scene = useStore(s => s.scene);
  const pois = useStore(s => s.pois);
  const particles = useStore(s => s.gfx.particles);
  const editing = useStore(s => s.edit != null);
  const world = useMemo(() => ({
    name: scene.name,
    mats: createMaterials(scene),
    rain: createRain(scene.theme),
    room: scene.room,
    theme: scene.theme,
  }), [scene]);
  useEffect(() => () => { world.mats.dispose(); world.rain.dispose(); }, [world]);
  const { background, fog } = scene.theme;

  return (
    <WorldContext.Provider value={world}>
      <color attach="background" args={[background]} />
      <fog attach="fog" args={[background, fog[0], fog[1]]} />
      <Ticker world={world} />
      <Telemetry />
      <CameraRig />
      <AimAtCentre />
      <Room />
      {scene.decor.map((o, i) => <PlacedObject key={i} slot={i} object={o} editKey={`decor:${i}`} />)}
      {pois.map(p => <PoiObjects key={p.id} poi={p} />)}
      <Markers />
      <Avatars />
      {editing && <EditMarks />}
      {editing && <Suspense fallback={null}><Gizmo /></Suspense>}
      <Particles count={Math.round(scene.effects.particles * particles)} />
    </WorldContext.Provider>
  );
}
