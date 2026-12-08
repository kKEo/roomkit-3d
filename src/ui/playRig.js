import * as THREE from 'three';
import { useStore, runtime, editGroups } from '../state/store.js';
import { isMet } from '../net/condition.js';
import { getShared, sharedKeys } from '../net/shared.js';
import { useSync } from '../net/syncStore.js';
import { syncTarget } from '../net/sync.js';
import { standingOn } from '../physics/standing.js';
import { interiorWalls } from '../lib/walls.js';

/**
 * The browser half of play mode (src/lib/play.js): `window.__roomkit.play`, the handle a script plays a visitor by.
 * The viewer is the one visitors get, with nothing left out; the handle only does what a visitor can do.
 *
 *   __roomkit.play.state()            where the visitor is, which stops and doorways are locked, the shared values
 *   await __roomkit.play.go('exit')   go to a stop, as a click on its marker does: refused while it is locked
 *   await __roomkit.play.click('dial lock', 'dial 1')   click a part of an object, by the handler a click would reach
 *   __roomkit.play.walk('west plate') get down on foot, facing where the stop's camera looked; the script then holds
 *                                     the W key until `standing()` is the key this gave back
 *
 * `document.documentElement.dataset.scene` turns "ready" once the scene is up, the first flight has landed and the
 * page has joined its event; "error" when the scene could not be shown.
 */

const frames = n => new Promise(resolve => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : resolve()); step(); });
async function until(ok, ms) {
  for (const t0 = performance.now(); !ok();) { if (performance.now() - t0 > ms) return false; await frames(1); }
  return true;
}

/** Tells a waiting script that the scene cannot be played, and why. */
export function playFailed(lines) {
  window.__roomkit = { ...window.__roomkit, error: lines };
  document.documentElement.dataset.scene = 'error';
}

/** The one object with that `name`: `{ obj, poi, key, stand }`, or `{ error }`. `key` finds its drawn group, `stand` is what a body on it stands on. */
function objectNamed(name) {
  const st = useStore.getState(), hits = [];
  for (const poi of st.pois) poi.objects.forEach((obj, i) => { if (obj.name === name) hits.push({ obj, poi, key: `${poi.file}:${i}`, stand: `${poi.id}:${i}` }); });
  st.scene.decor.forEach((obj, i) => { if (obj.name === name) hits.push({ obj, poi: null, key: `decor:${i}`, stand: `decor:${i}` }); });
  if (hits.length === 1) return hits[0];
  return { error: hits.length ? `"${name}" names ${hits.length} objects; give them different names` : `no object is named "${name}"` };
}

/** A visitor acts on an object of a stop from that stop: the stop's lock is what keeps a puzzle's parts out of reach. */
function within(found) {
  const st = useStore.getState();
  if (!found.poi || st.current === found.poi.id) return null;
  return `"${found.obj.name}" belongs to stop "${found.poi.id}", and the visitor is ${st.current ? `at "${st.current}"` : 'at no stop'}: go there first`;
}

/** The parts of a drawn object a click reaches: `[{ name, object, onClick }]`. */
function clickable(group) {
  const out = [];
  group.traverse(o => {
    const onClick = o.__r3f?.handlers?.onClick;
    if (typeof onClick === 'function') out.push({ name: o.userData?.hotspot ?? o.name ?? '', object: o, onClick });
  });
  return out;
}

/** Installs the handle; the page is "ready" when a visitor could start. */
export function installPlay({ visitor }) {
  const st = () => useStore.getState();
  const hook = {
    visitor,
    state() {
      const s = st();
      return {
        visitor,
        current: s.current ?? null,
        stops: s.pois.map(p => ({ id: p.id, locked: !!p.lock && !isMet(p.lock) })),
        doorways: interiorWalls(s.scene.room).flatMap(w => w.openings.map(o => ({ wall: w.name ?? null, opening: o.index, locked: !!o.lock && !isMet(o.lock) }))),
        shared: Object.fromEntries(sharedKeys().sort().map(k => [k, getShared(k)])),
        standing: standingOn(),
        walks: !!s.scene.camera.walk,
        notice: s.notice?.text ?? null,
        peers: useSync.getState().peers.length,
      };
    },
    standing: () => standingOn(),
    async go(id) {
      const before = st();
      if (id != null && !before.pois.some(p => p.id === id)) return { ok: false, error: `no stop has the id "${id}" (stops: ${before.pois.map(p => p.id).join(', ')})` };
      const seen = before.notice?.nonce ?? 0;
      before.goTo(id, 250);
      const after = st();
      if ((after.current ?? null) !== (id ?? null)) {
        const said = after.notice && after.notice.nonce !== seen ? after.notice.text : null;
        return { ok: false, error: said ? `the viewer refused: ${said}` : 'the viewer did not go there' };
      }
      const nonce = after.nav?.nonce;
      const arrived = nonce == null || after.nav === before.nav || await until(() => runtime.arrived === nonce, 8000);
      await frames(4);
      return arrived ? { ok: true } : { ok: false, error: 'the camera did not get there' };
    },
    async click(name, part = null) {
      const found = objectNamed(name);
      if (found.error) return { ok: false, error: found.error };
      const far = within(found);
      if (far) return { ok: false, error: far };
      const group = editGroups.get(found.key);
      if (!group) return { ok: false, error: `"${name}" is not drawn` };
      const parts = clickable(group), names = [...new Set(parts.map(p => p.name).filter(Boolean))];
      const hit = part == null ? (parts.length === 1 ? parts[0] : null) : parts.find(p => p.name === part);
      if (!hit) {
        if (!parts.length) return { ok: false, error: `nothing of "${name}" answers a click` };
        return { ok: false, error: part == null ? `"${name}" has ${parts.length} clickable parts; name one with "part": ${names.join(', ')}` : `"${name}" has no clickable part "${part}" (parts: ${names.join(', ') || 'unnamed'})` };
      }
      const point = hit.object.getWorldPosition(new THREE.Vector3());
      hit.onClick({ stopPropagation() {}, delta: 0, object: hit.object, eventObject: hit.object, point, nativeEvent: null });
      await frames(3);
      return { ok: true, part: hit.name };
    },
    walk(name) {
      const s = st();
      if (!s.scene.camera.walk) return { ok: false, error: 'nobody walks in this scene (it has no camera.walk): a visitor stands at a stop by going to it' };
      const found = objectNamed(name);
      if (found.error) return { ok: false, error: found.error };
      const far = within(found);
      if (far) return { ok: false, error: far };
      s.freeFly();
      return st().free ? { ok: true, key: found.stand } : { ok: false, error: 'the viewer did not let the visitor down on foot' };
    },
  };
  window.__roomkit = { ...window.__roomkit, play: hook };
  (async () => {
    const inEvent = !!syncTarget(st().scene);
    const up = await until(() => st().started && !runtime.transiting && (!inEvent || useSync.getState().status === 'online'), 20000);
    await frames(4);
    if (up) document.documentElement.dataset.scene = 'ready';
    else playFailed([inEvent && useSync.getState().status !== 'online' ? 'the page did not join its event: the sync server did not answer' : 'the scene did not start']);
  })();
  return hook;
}
