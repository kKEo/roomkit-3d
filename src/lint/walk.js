import { walkSettings } from '../physics/engine.js';
import { sceneSolids } from '../lib/solids.js';
import { walkMap } from '../lib/walkMap.js';
import { interiorWalls } from '../lib/walls.js';
import { describeCondition } from '../lib/condition.js';

const n = v => String(Math.round(v * 100) / 100);

/**
 * What a scene looks like to a body on foot (`camera.walk`): its sizes, every solid sorted by what it does to the
 * body, the floor it can stand on, and what it reaches from where the page opens. Null when the scene is not
 * walked in. `start` is the floor under the opening stop's camera (or under `camera.start` given as a pose),
 * moved to the nearest free floor; `stops` gives the same for every stop.
 */
export function walkSurvey(scene, pois) {
  if (!scene.camera?.walk) return null;
  const settings = walkSettings(scene.camera.walk), solids = sceneSolids(scene, pois);
  const map = walkMap({ footprint: scene.room.footprint, solids }, settings);
  const spot = pos => { const f = map.nearestFree(pos[0], pos[2]); return f && f.distance <= settings.radius * 4 ? f : null; };
  const opening = scene.camera.start;
  const first = typeof opening === 'string' ? pois.find(p => p.id === opening) : null;
  const from = opening && typeof opening === 'object' ? opening.position : (first ?? pois[0])?.camera.position;
  const start = from ? spot(from) : null;
  const reach = start ? map.reach(start.x, start.z) : null;
  const kind = s => (s.while ? 'sometimes' : s.y0 >= settings.height ? 'under' : s.y1 <= settings.step ? 'onto' : 'blocks');
  return {
    settings, solids, map, start, reach, kind,
    stops: pois.map(p => { const at = spot(p.camera.position); return { poi: p, at, reached: !!(at && reach?.has(at.x, at.z)) }; }),
  };
}

/**
 * A scene that is walked in (`camera.walk`) has to be one a body can get round: every doorway takes the body,
 * there is floor to stand on where the page opens, and every stop can be walked to from there once every lock is
 * open. Does nothing in a scene without `camera.walk`.
 */
export function walk({ scene, pois, add, sceneFile }) {
  const s = walkSurvey(scene, pois);
  if (!s) return;
  const { radius, height } = s.settings, body = `a body ${n(radius * 2)} m across and ${n(height)} m tall (camera.walk.eye ${n(s.settings.eye)})`;
  for (const w of interiorWalls(scene.room)) {
    for (const o of w.openings) {
      const narrow = o.width < radius * 2 + 0.1, low = o.height < height;
      if (!narrow && !low) continue;
      add('warn', 'WALK_DOORWAY', sceneFile, `room.walls.${w.index}.openings.${o.index}`,
        `the doorway of "${w.name}" (opening ${o.index}) is ${n(o.width)} m wide and ${n(o.height)} m high: too ${narrow ? 'narrow' : 'low'} for ${body}`,
        `make it at least ${n(radius * 2 + 0.2)} m wide and ${n(height + 0.1)} m high, or lower camera.walk.eye`);
    }
  }
  if (!pois.length) return;
  if (!s.start) {
    add('warn', 'WALK_START', sceneFile, 'camera.start', `there is no free floor for ${body} where the page opens`, 'open the page at a stop whose camera stands over free floor, or move what stands there');
    return;
  }
  for (const { poi, at, reached } of s.stops) {
    if (reached) continue;
    add('warn', 'WALK_CUT_OFF', `${scene.name}/${poi.file}`, 'camera.position',
      at ? `stop "${poi.id}" cannot be walked to from where the page opens, even with every lock open` : `stop "${poi.id}" has no free floor under its camera for ${body}`,
      at ? 'something solid closes the way: widen a doorway, move an object, or give a door `"solid": false` or a condition' : 'move the camera over free floor, or move what stands there');
  }
}

/** The "on foot" part of the read-back (src/lint/describe.js): lines of text, none for a scene that is not walked in. */
export function walkLines(scene, pois) {
  const s = walkSurvey(scene, pois);
  if (!s) return [];
  const o = s.settings, named = k => [...new Set(s.solids.filter(x => x.kind === 'object' && s.kind(x) === k).map(x => x.name ?? x.type))];
  const list = (title, names) => (names.length ? [`  ${title}: ${names.join(', ')}`] : []);
  const sometimes = s.solids.filter(x => x.kind === 'object' && x.while).map(x => `${x.name ?? x.type} while ${describeCondition(x.while)}`);
  return [
    '',
    `on foot: a body ${n(o.radius * 2)} m across and ${n(o.height)} m tall with eyes at ${n(o.eye)} m; walks ${n(o.speed)} m/s, runs ${n(o.run)} m/s; steps onto ${n(o.step)} m, jumps ${n(o.jumpHeight)} m`,
    ...list('in the way', named('blocks')),
    ...list('in the way only', sometimes),
    ...list('walked onto', named('onto')),
    ...list('passed under', named('under')),
    s.start
      ? `  floor to stand on: ${Math.round(s.map.area)} m², ${Math.round((100 * s.reach.area) / s.map.area)}% of it reached from where the page opens with every lock open`
      : `  floor to stand on: ${Math.round(s.map.area)} m²; none where the page opens`,
    ...s.stops.filter(v => !v.reached).map(v => `  NOTE: stop "${v.poi.id}" cannot be walked to`),
  ];
}
