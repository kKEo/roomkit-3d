import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorld } from './core.js';
import { runtime, useStore } from '../state/store.js';
import { syncClient, useSync } from '../net/sync.js';
import { flightCurve, posAt } from '../lib/flight.js';
import { dirOf } from '../net/protocol.js';
import { EASE } from '../lib/easing.js';
import { reducedMotion } from '../lib/env.js';
import { stepRide } from '../lib/ride.js';
import { segwayShape, headGeometry, riderGeometry, chassisGeometry, wheelsGeometry } from './segway.js';

const MAX = 256;            // instances allocated
const DRAWN = 120;          // at most this many avatars, the nearest ones, are drawn
const BUFFER_MS = 150;      // poses are drawn this far in the past, so there is always a next sample to lerp to
const NEAR = 0.6;           // an avatar this close to the camera is not drawn (it would fill the view)
const HEAD = 0.16, BODY_H = 0.55, BODY_R = 0.17;

/**
 * The figure drawn for a visitor. In a scene that is flown in (`walk` null) it is `{ head, bodyH, bodyR }`, a head
 * centred on the visitor's eyes with a short body under it: a camera has no feet. In a scene visitors walk in
 * (`camera.walk`) it is a person riding a segway (`segwayShape`, which adds `deck`, `wheelR` and `track`): the
 * wheels stand on the floor, `walk.eye` below the eyes. Every page of an event has the same scene, so this needs
 * nothing from the network.
 */
export function avatarShape(walk) {
  if (!walk) return { head: HEAD, bodyH: BODY_H, bodyR: BODY_R };
  return segwayShape(walk.eye);
}
const Z = new THREE.Vector3(0, 0, 1);

/** Where a peer is right now: replays its flight, or interpolates its poses; writes position (eye level) and gaze into `out`. */
export function peerPose(peer, serverNow, now, room, out) {
  const { intent, samples } = peer;
  // poses arrive only while flying by hand (the client drops them when a new flight intent comes in)
  if (samples.length) {
    // flying by hand: draw the pose BUFFER_MS ago, between the two samples around that moment
    const t = now - BUFFER_MS;
    let a = samples[0], b = samples[0];
    for (let i = 0; i < samples.length; i++) { if (samples[i].t <= t) a = samples[i]; b = samples[i]; if (samples[i].t > t) break; }
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    out.position.fromArray(a.pose.position).lerp(out.tmp.fromArray(b.pose.position), k);
    const yaw = a.pose.yaw + (b.pose.yaw - a.pose.yaw) * k, pitch = a.pose.pitch + (b.pose.pitch - a.pose.pitch) * k;
    out.dir.fromArray(dirOf(yaw, pitch));
    return true;
  }
  if (!intent) return false;
  const { from, to } = intent;
  if (!to || !intent.duration) {
    out.position.fromArray(from.position);
    out.dir.fromArray(from.target).sub(out.position).normalize();
    return true;
  }
  if (!intent.flight) {
    const p0 = new THREE.Vector3().fromArray(from.position), p1 = new THREE.Vector3().fromArray(to.position);
    const curve = flightCurve(p0, p1, { arc: intent.arc !== false, room });
    intent.flight = { curve, len: curve ? curve.getLength() : 0, p1, t0: new THREE.Vector3().fromArray(from.target), t1: new THREE.Vector3().fromArray(to.target) };
  }
  const tr = intent.flight;
  const t = Math.min(1, Math.max(0, (serverNow - intent.at) / intent.duration));
  const easeFn = Object.hasOwn(EASE, intent.ease) ? EASE[intent.ease] : EASE.quint; // an own name only: "__proto__" would find Object.prototype
  const e = intent.reverse ? 1 - easeFn(1 - t) : easeFn(t);
  const gaze = intent.reverse ? 1 - EASE.cubic(Math.min(1, (1 - t) * 1.3)) : EASE.cubic(Math.min(1, t * 1.3));
  posAt(tr, e, out.position);
  out.dir.lerpVectors(tr.t0, tr.t1, gaze).sub(out.position).normalize();
  return true;
}

const X = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0);

/**
 * The other visitors of the event, one instanced mesh per part, placed where each peer's camera is (flight replay
 * or pose interpolation) and tinted with the peer's colour. In a scene that is flown in a visitor is a head and a
 * short body. In a scene visitors walk in it is a rider on a segway that stands on the floor (`avatarShape`),
 * leans forward and back with its speed and turns its wheels. Either figure follows its peer smoothly
 * (`stepRide`), so it glides from where it was last drawn to where the peer now is.
 * This visitor's own avatar is never drawn.
 */
export function Avatars() {
  const active = useSync(s => s.active);
  const { room, theme } = useWorld();
  const walk = useStore(s => s.scene?.camera.walk ?? null);
  const shape = useMemo(() => avatarShape(walk), [walk]);
  const riding = shape.deck != null;
  const heads = useRef(), bodies = useRef(), chassis = useRef(), wheels = useRef();
  const color = useMemo(() => new THREE.Color(), []);
  const out = useMemo(() => ({ position: new THREE.Vector3(), dir: new THREE.Vector3(), tmp: new THREE.Vector3() }), []);
  const m = useMemo(() => ({ mat: new THREE.Matrix4(), q: new THREE.Quaternion(), turn: new THREE.Quaternion(), tilt: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1), p: new THREE.Vector3(), axle: new THREE.Vector3(), arr: [0, 0, 0] }), []);
  const materials = useMemo(() => {
    const head = new THREE.MeshBasicMaterial({ color: theme.accent, toneMapped: false, transparent: true, opacity: 0.9 });
    const body = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, opacity: 0.45, wireframe: true });
    // the rider and the machine carry their shading as vertex colours (src/scene/segway.js)
    const solid = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, vertexColors: true });
    return { head, body, solid };
  }, [theme.accent]);
  useEffect(() => () => { materials.head.dispose(); materials.body.dispose(); materials.solid.dispose(); }, [materials]);
  const geometries = useMemo(() => riding ? { head: headGeometry(shape), rider: riderGeometry(shape), chassis: chassisGeometry(shape), wheels: wheelsGeometry(shape) } : null, [riding, shape]);
  useEffect(() => () => { if (geometries) for (const g of Object.values(geometries)) g.dispose(); }, [geometries]);

  useFrame((_, delta) => {
    const client = syncClient();
    const H = heads.current, B = bodies.current, C = chassis.current, W = wheels.current;
    if (!H || !B) return;
    if (!client) { H.count = B.count = 0; if (C) C.count = 0; if (W) W.count = 0; return; }
    const now = Date.now(), serverNow = client.serverNow();
    const dt = Math.min(0.1, delta);
    const cam = runtime.camPos;
    const motion = { lean: riding && !reducedMotion, wheelR: shape.wheelR };
    // where everyone is; with a crowd, only the nearest DRAWN get an avatar (the rest keep no `drawn`, so no label either)
    const placed = [];
    for (const peer of client.peers.values()) {
      if (!peerPose(peer, serverNow, now, room, out)) { peer.drawn = peer.ride = null; continue; }
      // the figure follows the peer rather than jumping to it; looking straight up or down keeps the heading it had
      const flat = Math.hypot(out.dir.x, out.dir.z);
      const yaw = flat > 1e-4 ? Math.atan2(out.dir.x, out.dir.z) : peer.ride?.yaw ?? 0;
      const ride = peer.ride = stepRide(peer.ride, out.position.toArray(m.arr), yaw, dt, motion);
      const dx = ride.p[0] - cam[0], dy = ride.p[1] - cam[1], dz = ride.p[2] - cam[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < NEAR * NEAR) { peer.drawn = null; continue; }
      peer.drawn = out.position.fromArray(ride.p).toArray(peer.drawn ?? []);
      peer.dir = out.dir.toArray(peer.dir ?? []);
      peer.d2 = d2;
      placed.push(peer);
    }
    if (placed.length > DRAWN) { placed.sort((a, b) => a.d2 - b.d2); for (let i = DRAWN; i < placed.length; i++) placed[i].drawn = null; placed.length = DRAWN; }
    let n = 0;
    for (const peer of placed) {
      if (n >= MAX) break;
      const { ride } = peer;
      out.position.fromArray(ride.p); out.dir.fromArray(peer.dir);
      m.turn.setFromAxisAngle(UP, ride.yaw);
      color.set(peer.color);
      if (riding) {
        // everything above the axle leans about it; the wheels stay on the floor and turn
        m.axle.copy(out.position); m.axle.y -= walk.eye - shape.wheelR;
        m.q.copy(m.turn).multiply(m.tilt.setFromAxisAngle(X, ride.lean));
        m.p.set(0, -shape.wheelR, 0).applyQuaternion(m.q).add(m.axle);
        m.mat.compose(m.p, m.q, m.s);
        B.setMatrixAt(n, m.mat); C.setMatrixAt(n, m.mat);
        W.setMatrixAt(n, m.mat.compose(m.axle, m.tilt.setFromAxisAngle(X, ride.spin).premultiply(m.turn), m.s));
        // the head leans with the body, and the name tag follows it
        out.position.set(0, walk.eye - shape.wheelR, 0).applyQuaternion(m.q).add(m.axle);
        out.position.toArray(peer.drawn);
      } else {
        // body: upright, turned the way the peer looks
        m.p.copy(out.position); m.p.y -= shape.head + shape.bodyH / 2;
        B.setMatrixAt(n, m.mat.compose(m.p, m.turn, m.s));
      }
      // head: looks along the gaze
      m.q.setFromUnitVectors(Z, out.dir);
      H.setMatrixAt(n, m.mat.compose(out.position, m.q, m.s));
      H.setColorAt(n, color); B.setColorAt(n, color);
      n++;
    }
    for (const mesh of [H, B, C, W]) {
      if (!mesh) continue;
      mesh.count = n;
      if (!n) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  if (!active) return null;
  return (
    <group>
      {riding ? (
        <>
          <instancedMesh key="head" ref={heads} args={[geometries.head, materials.solid, MAX]} frustumCulled={false} />
          <instancedMesh key="rider" ref={bodies} args={[geometries.rider, materials.solid, MAX]} frustumCulled={false} />
          <instancedMesh ref={chassis} args={[geometries.chassis, materials.solid, MAX]} frustumCulled={false} />
          <instancedMesh ref={wheels} args={[geometries.wheels, materials.solid, MAX]} frustumCulled={false} />
        </>
      ) : (
        <>
          <instancedMesh key="ball" ref={heads} args={[undefined, undefined, MAX]} material={materials.head} frustumCulled={false}>
            <sphereGeometry args={[shape.head, 12, 10]} />
          </instancedMesh>
          <instancedMesh key="body" ref={bodies} args={[undefined, undefined, MAX]} material={materials.body} frustumCulled={false}>
            <capsuleGeometry args={[shape.bodyR, shape.bodyH - 2 * shape.bodyR, 3, 8]} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
