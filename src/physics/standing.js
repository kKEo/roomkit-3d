import { useSyncExternalStore } from 'react';

/**
 * What this visitor's body stands on, for the objects of the scene to ask: the key of the placed object under its
 * feet (`sceneObjects` keys: "decor:3", "<stop id>:0"), or null on the floor, in the air, or when the visitor is
 * not on foot. The camera rig sets it while the visitor walks (src/scene/CameraRig.jsx); an object reads it with
 * the SDK's `useStandingOn()` (src/prefabs/sdkCore.js). Only this page's own visitor: what the others stand on
 * reaches a scene through held keys (src/net/held.js), which an object holds while it is stood on.
 */
let under = null;
const subscribers = new Set();
const subscribe = cb => { subscribers.add(cb); return () => subscribers.delete(cb); };

/** The key of the object under the visitor's feet, or null. */
export const standingOn = () => under;

/** Say what the visitor stands on now (null for nothing); subscribers hear of a change only. */
export function setStanding(key) {
  const next = key ?? null;
  if (next === under) return;
  under = next;
  for (const cb of [...subscribers]) cb();
}

/** The key `sceneObjects` gives the object at `slot` of stop `poi` (null for decor). */
export const objectKey = (poi, slot) => (slot == null ? null : poi == null ? `decor:${slot}` : `${poi}:${slot}`);

/** Whether the visitor stands on the object with that key, re-rendering when it changes; false for a null key. */
export function useStanding(key) {
  const snap = () => key != null && under === key;
  return useSyncExternalStore(subscribe, snap, snap);
}
