import { conditionKeys, describeCondition } from '../lib/condition.js';
import { interiorWalls } from '../lib/walls.js';
import { closest } from '../config/keyHelp.js';

/**
 * Locks and conditions (src/lib/condition.js): every key a lock or a `when` waits for has to be one something in
 * the scene can set, or the lock never opens and the block never shows. What writes a shared key: a `set` or
 * `toggle` action, or an object whose type declares it in its meta's `keys` (`writes`); what holds a key: an
 * object whose type declares it (`holds`). A key nothing writes is most often a typo, and the finding names the
 * nearest key that is written.
 */
export function locks({ scene, pois, all, add, sceneFile }) {
  const writes = new Set(), holds = new Set();
  for (const { obj } of all) {
    for (const a of Object.values(obj.actions ?? {})) if (a.type === 'set' || a.type === 'toggle') writes.add(a.key);
    try {
      const k = scene.registry.get(obj.type)?.keys?.(obj.props);
      for (const key of k?.writes ?? []) writes.add(key);
      for (const key of k?.holds ?? []) holds.add(key);
    } catch { /* a type whose keys() throws is reported by the prefab checks */ }
  }

  const check = (cond, file, path, what) => {
    const { shared, held } = conditionKeys(cond);
    for (const key of shared) {
      if (writes.has(key)) continue;
      const near = closest(key, [...writes]);
      add('warn', 'KEY_UNWRITTEN', file, `${path}.shared.${key}`, `${what} waits for the shared key "${key}", which nothing in the scene writes`,
        near ? `did you mean "${near}"? Otherwise a \`set\`/\`toggle\` action or an object type's meta \`keys.writes\` must name it` : 'a `set`/`toggle` action or an object type\'s meta `keys.writes` must name it');
    }
    for (const key of held) {
      if (holds.has(key)) continue;
      const near = closest(key, [...holds]);
      add('warn', 'KEY_UNHELD', file, `${path}.held`, `${what} waits for "${key}" to be held, which nothing in the scene holds`,
        near ? `did you mean "${near}"? Otherwise an object type's meta \`keys.holds\` must name it` : 'an object type whose meta `keys.holds` names it must stand in the scene');
    }
  };

  for (const p of pois) {
    const file = `${scene.name}/${p.file}`;
    if (p.lock) check(p.lock, file, 'lock', `the lock of stop "${p.id}"`);
    p.content.blocks.forEach((b, i) => { if (b.when) check(b.when, file, `content.blocks.${i}.when`, `block ${i}`); });
  }
  for (const w of interiorWalls(scene.room)) {
    for (const o of w.openings) if (o.lock) check(o.lock, sceneFile, `room.walls.${w.index}.openings.${o.index}.lock`, `the doorway of "${w.name}" (opening ${o.index})`);
  }

  // where the page opens must be open: a locked stop there would leave the visitor nowhere
  const start = scene.camera?.start;
  const first = typeof start === 'string' ? pois.find(p => p.id === start) : null;
  if (first?.lock) add('warn', 'LOCK_START', sceneFile, 'camera.start', `the page opens at stop "${first.id}", which is locked until ${describeCondition(first.lock)}`, 'open the page at a stop without a lock, or at the overview');
  if (pois.length && pois.every(p => p.lock)) add('warn', 'LOCK_ALL', sceneFile, 'poi', 'every stop is locked, so a visitor cannot reach any of them to start', 'leave the first stop without a lock');
}
