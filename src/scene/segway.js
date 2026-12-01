import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * The figure of a visitor on foot: a person standing on a segway (src/scene/Avatars.jsx). Three geometries, each
 * drawn as one instanced mesh: the rider (legs, trunk, arms that hold the bar), the machine (deck, post, bar) and
 * the pair of wheels; the head is a fourth, so it can look where the visitor looks. The rider and the machine have their origin on the floor under the axle and face +Z; the
 * wheels have theirs on the axle, so they can turn about it.
 *
 * The scene has no lights, so each geometry carries its shading as vertex colours: lit from above and a little
 * from the front. No JSX: the tests build these in Node.
 */

const HUMAN_EYE = 1.6;      // the eye height the proportions below are given for
const LIGHT = new THREE.Vector3(0.25, 1, 0.45).normalize();
const Y = new THREE.Vector3(0, 1, 0);

/**
 * The sizes of the rider and the segway for a walker whose eyes are `eye` above the floor, in metres: `head` the
 * head's radius, `deck` the height the feet stand at, `wheelR` the wheel radius (the axle's height, about which the
 * figure leans), `track` half the distance between the wheels, and `bodyH`, from the feet to the head's centre.
 */
export function segwayShape(eye) {
  const k = eye / HUMAN_EYE, deck = 0.22 * k, head = 0.12 * k;
  return { head, bodyH: eye - head - deck, bodyR: 0.14 * k, deck, wheelR: 0.2 * k, track: 0.29 * k, k };
}

/** Gives a geometry its colour: `tone` (0 to 1, a grey) shaded by how far each face looks towards the light. */
function shade(geo, tone) {
  const n = geo.attributes.normal, colors = new Float32Array(n.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    const c = tone * (0.55 + 0.45 * Math.max(0, v.fromBufferAttribute(n, i).dot(LIGHT)));
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = c;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** A rounded limb of radius `r` from `a` to `b` (`[x, y, z]`). */
function limb(a, b, r, tone = 1) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), d = to.clone().sub(from);
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.001, d.length()), 3, 8);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()));
  geo.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return shade(geo, tone);
}

function box(size, at, tone) {
  const geo = new THREE.BoxGeometry(...size);
  geo.translate(...at);
  return shade(geo, tone);
}

function merged(parts) {
  const geo = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  return geo;
}

/** Where the hands hold the bar, for a figure of scale `k`: `[x, y, z]` of the right hand; the left is mirrored in x. */
const grip = k => [0.2 * k, 1.04 * k, 0.2 * k];

/** The rider's head, centred on its own origin (the eyes), in the visitor's colour like the body. */
export function headGeometry(shape) {
  return shade(new THREE.SphereGeometry(shape.head, 16, 12), 1);
}

/** The rider without the head: feet on the deck, hips, trunk, and arms down to the bar. Tinted with the visitor's colour. */
export function riderGeometry(shape) {
  const { k, deck } = shape;
  const hip = 0.93 * k, shoulder = 1.36 * k, [gx, gy, gz] = grip(k);
  const trunk = new THREE.CapsuleGeometry(0.13 * k, shoulder - hip - 0.1 * k, 4, 12);
  trunk.scale(1.15, 1, 0.75);
  trunk.translate(0, (hip + shoulder) / 2, 0);
  return merged([
    shade(trunk, 1),
    limb([-0.09 * k, deck + 0.06 * k, 0], [-0.08 * k, hip, 0], 0.06 * k, 0.8),
    limb([0.09 * k, deck + 0.06 * k, 0], [0.08 * k, hip, 0], 0.06 * k, 0.8),
    limb([-0.19 * k, shoulder, 0], [-gx, gy, gz - 0.03 * k], 0.042 * k, 0.9),
    limb([0.19 * k, shoulder, 0], [gx, gy, gz - 0.03 * k], 0.042 * k, 0.9),
    // the neck, so the head does not float
    limb([0, shoulder, 0], [0, 1.5 * k, 0], 0.045 * k, 0.9),
  ]);
}

/** The machine without its wheels: the deck between them, the post and the bar the rider holds. */
export function chassisGeometry(shape) {
  const { k, deck, track } = shape;
  const [gx, gy, gz] = grip(k);
  return merged([
    box([(track - 0.05 * k) * 2, 0.05 * k, 0.3 * k], [0, deck - 0.025 * k, 0], 0.5),
    limb([0, deck, 0.1 * k], [0, gy, gz], 0.022 * k, 0.75),
    limb([-gx - 0.04 * k, gy, gz], [gx + 0.04 * k, gy, gz], 0.02 * k, 0.3),
  ]);
}

/** Both wheels, centred on the axle: a dark tyre with a light cross of spokes each, so their turning shows. */
export function wheelsGeometry(shape) {
  const { k, wheelR, track } = shape;
  const tube = 0.035 * k, parts = [];
  for (const x of [-track, track]) {
    const tyre = new THREE.TorusGeometry(wheelR - tube, tube, 8, 20);
    tyre.rotateY(Math.PI / 2);
    tyre.translate(x, 0, 0);
    parts.push(shade(tyre, 0.22));
    const span = (wheelR - tube) * 2;
    parts.push(box([0.02 * k, span, 0.03 * k], [x, 0, 0], 0.85), box([0.02 * k, 0.03 * k, span], [x, 0, 0], 0.85));
  }
  return merged(parts);
}
