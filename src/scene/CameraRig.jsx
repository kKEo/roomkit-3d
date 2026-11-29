import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore, runtime } from '../state/store.js';
import { EASE } from '../lib/easing.js';
import { reducedMotion } from '../lib/env.js';
import { DEG } from '../lib/math.js';
import { flightCurve, flightDuration, posAt } from '../lib/flight.js';
import { presence } from '../net/sync.js';
import { collide, roomColliders } from '../lib/collide.js';
import { isMet } from '../net/condition.js';
import { loadEngine } from '../physics/engine.js';
import { createWalker, walkInput } from '../physics/walker.js';
import { setStanding } from '../physics/standing.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const LOOK = 0.004;     // free fly: radians per pixel of middle-drag
const PITCH = 1.45;     // free fly: how far up / down the gaze may tilt (short of straight up, where yaw breaks down)
const DOLLY = 0.005;    // free fly: metres per unit of wheel delta, along the gaze and sideways
const GRAB = 5;         // free fly, touch: how far away (m) the point is that a two-finger drag keeps under the fingers

/**
 * Turn the gaze by the pending middle-drag and finger drag: leaves the new direction in `tmp.fwd` and returns its
 * `yaw` and how far ahead the target was (`reach`). Shared by flying and walking.
 */
function turn(b, tmp, px) {
  const { fly } = runtime, t = fly.touch;
  const f = tmp.fwd.subVectors(b.tgt, b.pos);
  const reach = Math.max(1, f.length());
  f.normalize();
  const yaw = Math.atan2(f.x, f.z) - fly.look.x * LOOK + t.look.x * px;
  const pitch = Math.min(PITCH, Math.max(-PITCH, Math.asin(f.y) - fly.look.y * LOOK + t.look.y * px));
  fly.look.x = fly.look.y = t.look.x = t.look.y = 0;
  f.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  return { yaw, reach };
}

/**
 * On foot (a scene with `camera.walk`): the gaze turns as in free fly, W A S D and the touch stick move the body
 * over the floor, Shift runs and Space jumps; the engine behind `walker` (src/physics/walker.js) does the rest.
 * The camera sits at the body's eyes. `tmp.ease` is what is left of the way from where the camera was when the
 * visitor took over to where the body's eyes are; it fades out, so the view does not jump.
 */
function stride(b, walker, seconds, tmp, px) {
  const { fly } = runtime, t = fly.touch;
  const { yaw, reach } = turn(b, tmp, px);
  // on foot the wheel, a pinch and a two-finger drag move nothing
  fly.dolly = fly.slide = t.pan.x = t.pan.y = t.pinch = 0;
  const eye = walker.step(walkInput({ keys: fly.keys, stick: fly.stick, yaw, run: fly.slow, jump: fly.jump }), seconds, tmp.eye);
  fly.jump = false;
  tmp.ease.multiplyScalar(reducedMotion ? 0 : Math.exp(-seconds * 8));
  b.pos.set(eye.x, eye.y, eye.z).add(tmp.ease);
  b.tgt.copy(b.pos).addScaledVector(tmp.fwd, reach);
  runtime.walk.grounded = walker.body.grounded;
  runtime.walk.on = walker.body.on;
  setStanding(walker.body.on?.key);
}

/**
 * Free fly: yaw / pitch the gaze by the pending middle-drag, accelerate towards the held WASD / QE
 * direction and slide along the gaze by the pending wheel delta. Moves the base pose `b` in place.
 *
 * A sideways scroll (a touchpad) slides it right or left the same way.
 *
 * Fingers, and the mouse dragging with its main button, take hold of the picture instead: a one-finger drag
 * turns the view so the room follows the finger
 * (drag right, look left), a two-finger drag slides the camera the other way and a pinch moves it along the
 * gaze. `px` is the angle one pixel covers (radians), which is what makes the room keep up with the finger.
 * With `walls` (from `roomColliders`) the camera slides along walls, pillars and the ceiling instead of
 * passing through them, once it is inside the room.
 */
function steer(b, vel, speed, dt, tmp, px, walls) {
  const { fly } = runtime;
  const from = tmp.from.copy(b.pos);
  const { reach } = turn(b, tmp, px);
  const f = tmp.fwd, t = fly.touch;
  const r = tmp.right.crossVectors(f, UP).normalize();
  const k = fly.keys, wish = tmp.look.set(0, 0, 0);
  if (k.has('KeyW')) wish.add(f);
  if (k.has('KeyS')) wish.sub(f);
  if (k.has('KeyD')) wish.add(r);
  if (k.has('KeyA')) wish.sub(r);
  if (k.has('KeyE')) wish.add(UP);
  if (k.has('KeyQ')) wish.sub(UP);
  if (wish.lengthSq()) wish.normalize().multiplyScalar(speed / (fly.slow ? 3 : 1));
  vel.lerp(wish, Math.min(1, dt * 8));
  b.pos.addScaledVector(vel, dt);
  const step = fly.dolly * Math.min(1, dt * 10);
  fly.dolly -= step;
  b.pos.addScaledVector(f, -step * DOLLY);
  const side = fly.slide * Math.min(1, dt * 10);
  fly.slide -= side;
  b.pos.addScaledVector(r, side * DOLLY);
  const m = px * GRAB; // metres per pixel at the grabbed distance
  b.pos.addScaledVector(r, -t.pan.x * m).addScaledVector(UP, t.pan.y * m).addScaledVector(f, t.pinch * m * 2);
  t.pan.x = t.pan.y = t.pinch = 0;
  b.pos.y = Math.max(0.2, b.pos.y); // stay above the floor
  if (walls) collide(walls, from, b.pos);
  b.tgt.copy(b.pos).addScaledVector(f, reach);
}


/**
 * Flies the camera between POIs along an arc through the room centre:
 * eased position, look-ahead target, FOV "warp" and slight roll mid-flight,
 * mouse parallax and a view offset that keeps the subject clear of the panel.
 * Zooming into a screen flies straight to a head-on view of it and holds the camera still.
 * In free fly (`free` in the store) the visitor steers the camera instead; see `steer`. In a scene visitors walk in
 * (`camera.walk`) taking the camera by hand puts them on their feet instead; see `stride`.
 */
export function CameraRig() {
  const { camera, scene: world } = useThree();
  const getThree = useThree(s => s.get);
  const scene = useStore(s => s.scene);
  const nav = useStore(s => s.nav);
  const zoom = useStore(s => s.zoom);
  const base = useRef(null);
  const sceneName = useRef(null);
  if (sceneName.current !== scene.name) {
    // a different scene starts from its own intro pose; the same scene reloaded keeps the camera where it is
    sceneName.current = scene.name;
    base.current = { pos: new V3(...scene.camera.intro.position), tgt: new V3(...scene.camera.intro.target) };
  }
  const transit = useRef(null);
  const last = useRef({ nav: null, zoom: null });
  const returnPose = useRef(null); // where the camera was when a screen was zoomed into: where Esc takes it back
  const tmp = useRef({ from: new V3(), fwd: new V3(), right: new V3(), up: new V3(), look: new V3(), centre: new V3(), vo: { x: 0, y: 0 }, still: 0, wasFree: false, ease: new V3(), eye: { x: 0, y: 0, z: 0 }, onFoot: false }).current;
  const vel = useRef(new V3()).current; // free-fly velocity
  // what free fly bumps into; null when the scene lets the camera through walls
  // a locked doorway (`openings[].lock`) stays solid until its lock opens, read live from the event
  const walls = useMemo(() => (scene?.camera.collide ? { ...roomColliders(scene.room), isOpen: isMet } : null), [scene]);

  // on foot: the walker for a scene with `camera.walk`, once its engine has loaded; null in a scene that is flown in
  const walker = useRef(null);
  useEffect(() => {
    if (!scene?.camera.walk) return undefined;
    let gone = false;
    loadEngine(scene.camera.walk.engine).then(engine => {
      if (!gone) walker.current = createWalker(engine, scene, useStore.getState().pois, isMet);
    }).catch(e => console.error(e));
    return () => { gone = true; walker.current?.dispose(); walker.current = null; tmp.onFoot = false; runtime.walk.on = null; setStanding(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  // `arc`: lift the path through the room centre (POI to POI); otherwise fly straight (zoom in/out)
  // `reverse`: play the flight profile backwards in time (the way back from a screen mirrors the way in)
  // `nonce`: the navigation this flight answers, handed back through `runtime.arrived` when it lands
  function startTransit(p1, t1, { dur, arc = true, poi = null, zoomed = false, resumeFree = false, reverse = false, nonce = null }) {
    const b = base.current;
    const p0 = b.pos.clone();
    const dist = p0.distanceTo(p1);
    const curve = flightCurve(p0, p1, { arc, room: scene.room });
    const f0 = b.tgt.clone().sub(p0).normalize(), f1 = t1.clone().sub(p1).normalize();
    // a flight through doorways is longer than the straight line, and takes the time its own length takes
    const duration = dur || flightDuration(curve?.userData?.routed ? curve.getLength() : dist, reducedMotion);
    transit.current = {
      curve, len: curve ? curve.getLength() : 0, p1, t0: b.tgt.clone(), t1,
      start: performance.now(),
      dur: duration,
      roll: arc ? Math.sign(new V3().crossVectors(f0, f1).y) || 1 : 0,
      warp: arc, poi, zoomed, resumeFree, reverse, nonce, shown: false,
    };
    // tell the other visitors, who replay the same flight for this visitor's avatar
    presence.flight({
      kind: zoomed ? 'zoom' : poi != null || !resumeFree ? 'poi' : 'view',
      from: { position: p0.toArray(), target: b.tgt.toArray() },
      to: { position: p1.toArray(), target: t1.toArray() },
      poi: zoomed ? undefined : poi, zoom: zoomed ? useStore.getState().zoom?.key : undefined,
      duration, ease: useStore.getState().settings.ease, arc, reverse: reverse || undefined,
    });
    runtime.transiting = true;
    runtime.zoomReady = false;
  }

  // camera of the POI with that id, or the room overview for null (and for an id that no longer exists)
  const viewOf = id => (id == null ? null : useStore.getState().pois.find(p => p.id === id)?.camera) ?? scene.camera.overview;

  useEffect(() => {
    const prev = last.current;
    last.current = { nav, zoom };
    if (zoom && zoom !== prev.zoom) {
      // fly straight to the screen, backing off along its normal until it fills ~82% of the view; the first
      // screen of a zoom remembers where the camera was (mid-flight or free flight included) for the way back
      if (!prev.zoom) returnPose.current = { pos: base.current.pos.clone(), tgt: base.current.tgt.clone() };
      const { size } = getThree();
      const fov = (size.width < size.height ? scene.camera.fovPortrait : scene.camera.fov) * DEG;
      const tan = Math.tan(fov / 2), aspect = size.width / size.height;
      const d = Math.max(zoom.h / 2 / tan, zoom.w / 2 / (tan * aspect)) / 0.82;
      const c = new V3(...zoom.center);
      startTransit(c.clone().addScaledVector(new V3(...zoom.normal), d), c, { dur: reducedMotion ? 300 : 900, arc: false, zoomed: true });
    } else if (nav && nav !== prev.nav) {
      const view = nav.view ?? viewOf(nav.id);
      startTransit(new V3(...view.position), new V3(...view.target), { dur: nav.duration, poi: nav.id, nonce: nav.nonce });
    } else if (!zoom && prev.zoom) {
      // back to where the visitor was before the screen (the store has already restored which POI that was)
      const back = returnPose.current;
      const view = back ? null : viewOf(nav?.id);
      const p1 = back ? back.pos : new V3(...view.position), t1 = back ? back.tgt : new V3(...view.target);
      returnPose.current = null;
      // the zoom flight played backwards: same straight line, same timing, facing the screen until the last part
      startTransit(p1, t1, { dur: reducedMotion ? 300 : 900, arc: false, reverse: true, resumeFree: !!useStore.getState().takeAfterZoom()?.free });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, zoom, scene]);

  useFrame(({ size, clock }, delta) => {
    if (!scene) return; // store reset during hot reload
    const dt = Math.min(0.05, delta);
    const time = clock.elapsedTime;
    const st = useStore.getState();
    const { settings } = st;
    const b = base.current;

    let warpFov = 0, roll = 0;
    const tr = transit.current;
    if (tr) {
      const t = Math.min(1, (performance.now() - tr.start) / tr.dur);
      // the gaze leads the motion: rotation finishes before the flight does; played in reverse, the camera keeps
      // facing where it was looking and turns only in the last part, the mirror image of the way in
      const ease = tr.reverse ? 1 - EASE[settings.ease](1 - t) : EASE[settings.ease](t);
      const gaze = tr.reverse ? 1 - EASE.cubic(Math.min(1, (1 - t) * 1.3)) : EASE.cubic(Math.min(1, t * 1.3));
      posAt(tr, ease, b.pos);
      if (tr.curve?.userData?.routed) {
        // through doorways: look along the way for most of the flight, turn to the stop in its last part
        const c = Math.min(1, Math.max(0, ease));
        tr.curve.getPointAt(Math.min(1, c + 0.08), tmp.look);
        if (tmp.look.distanceToSquared(b.pos) < 1e-6) tmp.look.copy(tr.t1);
        else tmp.look.sub(b.pos).normalize().multiplyScalar(4).add(b.pos);
        const away = EASE.cubic(Math.min(1, t / 0.2)), home = EASE.cubic(Math.min(1, Math.max(0, (t - 0.7) / 0.3)));
        b.tgt.lerpVectors(tr.t0, tmp.look, away).lerp(tr.t1, home);
      } else b.tgt.lerpVectors(tr.t0, tr.t1, gaze);
      const bell = Math.sin(Math.PI * t);
      if (tr.warp) {
        warpFov = bell * settings.warp;
        roll = settings.warp > 0 ? bell * 0.045 * tr.roll : 0;
      }
      runtime.progress = t;
      if (t > 0.8 && !tr.shown && tr.poi != null) { tr.shown = true; st.showPanel(tr.poi); }
      if (t >= 1) {
        transit.current = null; runtime.transiting = false; runtime.zoomReady = tr.zoomed;
        if (tr.nonce != null) runtime.arrived = tr.nonce;
        if (tr.resumeFree) st.freeFly(); // back from a screen to where the visitor was flying: hand the camera back
      }
    }

    if (st.free) {
      // taking the camera by hand drops a flight where it is
      if (transit.current) { transit.current = null; runtime.transiting = false; warpFov = roll = 0; }
      if (!tmp.wasFree) presence.flight({ kind: 'free', from: { position: b.pos.toArray(), target: b.tgt.toArray() } });
      const { width, depth } = scene.room;
      const fov = (size.width < size.height ? scene.camera.fovPortrait : scene.camera.fov) * DEG;
      if (scene.camera.walk) {
        const w = walker.current;
        if (w && !tmp.onFoot) {
          // set the body down under the camera; what is left of the way to its eyes fades out in `stride`
          tmp.onFoot = w.start(b.pos, { settle: reducedMotion });
          if (tmp.onFoot) tmp.ease.set(b.pos.x - w.body.position.x, b.pos.y - (w.body.position.y + w.settings.eye), b.pos.z - w.body.position.z);
        }
        // until the engine has loaded (or in a room with no floor to stand on) the visitor only looks around
        if (w && tmp.onFoot) stride(b, w, Math.min(0.25, delta), tmp, fov / size.height);
        else { turn(b, tmp, fov / size.height); b.tgt.copy(b.pos).addScaledVector(tmp.fwd, 4); }
      } else steer(b, vel, Math.max(6, Math.max(width, depth) / 2), dt, tmp, fov / size.height, walls);
      presence.pose(b.pos, b.tgt);
    } else { vel.set(0, 0, 0); tmp.onFoot = false; runtime.walk.on = null; runtime.walk.grounded = false; setStanding(null); }
    tmp.wasFree = st.free;

    // parallax: mouse, or a slow autonomous drift on touch devices
    const { mouse, ms } = runtime;
    if (runtime.touch) { mouse.x = Math.sin(time * 0.25) * 0.5; mouse.y = Math.cos(time * 0.19) * 0.3; }
    const k = Math.min(1, dt * 3);
    // zoomed in: hold the camera still so the DOM overlay stays pinned to the screen; flying: no sway under the pilot's hand
    tmp.still += ((st.zoom || st.free ? 1 : 0) - tmp.still) * Math.min(1, dt * 6);
    const calm = 1 - tmp.still;
    ms.x += (mouse.x - ms.x) * k; ms.y += (mouse.y - ms.y) * k;
    tmp.fwd.subVectors(b.tgt, b.pos).normalize();
    tmp.right.crossVectors(tmp.fwd, UP).normalize();
    tmp.up.crossVectors(tmp.right, tmp.fwd);
    const P = settings.parallax * calm;
    camera.position.copy(b.pos).addScaledVector(tmp.right, ms.x * P * 1.1).addScaledVector(tmp.up, -ms.y * P * 0.6);
    if (!reducedMotion && !runtime.still) camera.position.y += Math.sin(time * 0.6) * 0.05 * calm;
    tmp.look.copy(b.tgt).addScaledVector(tmp.right, ms.x * P * 0.12);
    camera.lookAt(tmp.look);
    if (roll) camera.rotateZ(roll);
    camera.fov = (size.width < size.height ? scene.camera.fovPortrait : scene.camera.fov) + warpFov;

    // shift the frame so the subject isn't hidden under the content panel
    const w = size.width, h = size.height, narrow = w < 760;
    const open = !st.panelCollapsed && st.current != null && !st.zoom;
    const tx = open && !narrow ? w * scene.effects.panelOffset : 0, ty = open && narrow ? h * 0.2 : 0;
    tmp.vo.x += (tx - tmp.vo.x) * k; tmp.vo.y += (ty - tmp.vo.y) * k;
    camera.setViewOffset(w, h, tmp.vo.x, tmp.vo.y, w, h);
    camera.updateProjectionMatrix();

    // outside the room (intro, overview) push the fog back, so the far side doesn't fade out
    if (world.fog) {
      const [n, f] = scene.theme.fog;
      const { centre, width, depth, height } = scene.room;
      const out = Math.max(0, camera.position.distanceTo(tmp.centre.set(centre[0], height / 2, centre[1])) - Math.max(width, depth) / 2);
      world.fog.near = n + out; world.fog.far = f + out;
    }

    runtime.camera = camera;
    runtime.time = time;
    b.pos.toArray(runtime.pose.position); b.tgt.toArray(runtime.pose.target);
    // the canvas rectangle on the page, so DOM overlays project correctly wherever the canvas sits
    const vw = runtime.view;
    vw.left = size.left; vw.top = size.top; vw.width = w; vw.height = h;
    camera.position.toArray(runtime.camPos);
    tmp.fwd.toArray(runtime.camDir);
  });

  return null;
}
