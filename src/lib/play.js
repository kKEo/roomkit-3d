import { z } from 'zod';

/**
 * A walk-through of a scene: visitors do what a solution says, in the real viewer, and what the brief asserts is
 * held against what that left behind (`node tools/scene.js play <scene>`, tools/scene/play.js). It answers what no
 * check of the files can: that a puzzle starts locked and that there is a way to open it.
 *
 * Two files, by two authors. What must be true is `brief.json › play`, written by whoever asked for the scene:
 * "the exit is locked at the start", "the exit was visited at the end". How to get there is `solution.json` in the
 * scene folder, written by whoever built it: the moves of one or more visitors. A move is only ever one a visitor
 * can make: go to a stop (refused while it is locked), click a part of an object, walk onto an object, wait.
 * Nothing in a solution can set the state of the scene.
 *
 * This file is the part with no browser in it: the two schemas, the page's address, and the verdict.
 */

const id = z.string().min(1).max(60);
const name = z.string().min(1).max(200);

/** One thing the brief asserts of a walk-through. */
export const playAssertSchema = z.union([
  z.strictObject({
    at: z.enum(['start', 'end']).describe('"start": before the first move; "end": after the last'),
    stop: id.describe('the id of a stop'),
    is: z.enum(['locked', 'open', 'visited']).describe('"locked" / "open": whether its lock holds it shut; "visited" (at the end only): a visitor got there during the walk-through'),
  }),
  z.strictObject({
    at: z.enum(['start', 'end']),
    doorway: name.describe('the "name" of an interior wall'),
    opening: z.number().int().min(0).max(40).default(0).describe('which of the wall\'s doorways, from 0'),
    is: z.enum(['locked', 'open']),
  }),
]);
export const playAssertsSchema = z.array(playAssertSchema).max(40);

const as = z.number().int().min(1).max(4).default(1).describe('which visitor makes the move, from 1');
/** One move of a solution. */
export const playStepSchema = z.union([
  z.strictObject({ as, go: id.nullable().describe('go to the stop with that id (null: the whole-room view); refused while the stop is locked') }),
  z.strictObject({
    as, click: name.describe('the "name" of an object; one of a stop can be clicked only by a visitor who is at that stop'),
    part: name.optional().describe('the clickable part, by the name its type gives it; may be left out when the object has one'),
    times: z.number().int().min(1).max(50).default(1),
  }),
  z.strictObject({ as, walk: name.describe('in a scene visitors walk in: walk straight ahead, from where the stop\'s camera looks, until standing on the object with that "name"') }),
  z.strictObject({ wait: z.number().int().min(1).max(5000).describe('milliseconds, for something that takes time') }),
]);
/** `solution.json`: how the scene's builder says it is played through. */
export const solutionSchema = z.strictObject({
  visitors: z.number().int().min(1).max(4).default(1).describe('how many visitors play at once; a plate that needs two at a time takes 2'),
  steps: z.array(playStepSchema).min(1).max(200),
});

/** A move in words, for the report. */
export function stepText(s) {
  const who = s.as && s.as !== 1 ? `visitor ${s.as} ` : '';
  if ('wait' in s) return `wait ${s.wait} ms`;
  if ('go' in s) return `${who}goes to ${s.go == null ? 'the whole-room view' : `stop "${s.go}"`}`;
  if ('walk' in s) return `${who}walks onto "${s.walk}"`;
  return `${who}clicks ${s.part ? `"${s.part}" of ` : ''}"${s.click}"${s.times > 1 ? ` ${s.times} times` : ''}`;
}

/** An assertion in words. */
export function assertText(a) {
  const what = a.stop !== undefined ? `stop "${a.stop}"` : `the doorway of "${a.doorway}"${a.opening ? ` (opening ${a.opening})` : ''}`;
  return `at the ${a.at}, ${what} is ${a.is}`;
}

/** What is wrong with a list of assertions for a scene with these stops and walls (`[{ name, openings }]`): lines, none when all can be judged. */
export function assertProblems(asserts, { stops, walls }) {
  const out = [];
  asserts.forEach((a, i) => {
    if (a.stop !== undefined) {
      if (!stops.includes(a.stop)) out.push({ index: i, message: `no stop has the id "${a.stop}" (stops: ${stops.join(', ') || 'none'})` });
      else if (a.is === 'visited' && a.at !== 'end') out.push({ index: i, message: '"visited" is asked at the end: nobody has gone anywhere at the start' });
    } else {
      const wall = walls.find(w => w.name === a.doorway);
      if (!wall) out.push({ index: i, message: `no interior wall is named "${a.doorway}" (walls: ${walls.map(w => w.name).filter(Boolean).join(', ') || 'none'})` });
      else if (a.opening >= wall.openings) out.push({ index: i, message: `"${a.doorway}" has ${wall.openings} doorway${wall.openings === 1 ? '' : 's'}; opening ${a.opening} is not one` });
    }
  });
  return out;
}

/** `{ event, visitor }` when the query string asks for play mode, else null. */
export function playFrom(search) {
  const q = new URLSearchParams(search);
  return q.has('play') ? { visitor: Number(q.get('play')) || 1 } : null;
}

/**
 * The verdict of a walk-through. `record` is what tools/scene/play.js saw: `{ start, end, visited, steps }`, where
 * `start` and `end` are a page's state (`{ stops: [{ id, locked }], doorways: [{ wall, opening, locked }] }`),
 * `visited` the stops some visitor got to, and `steps` each move with `ok` and, when it failed, `error`.
 *
 * Gives `{ ok, asserts: [{ text, ok, why }], steps }`. It holds only when every move was made and every assertion
 * is true; an assertion about something the page did not report is not true. No assertions at all is not a pass
 * either: a walk-through that was asked nothing has shown nothing.
 */
export function judgePlay(asserts, record) {
  const results = asserts.map(a => {
    const text = assertText(a), state = a.at === 'start' ? record.start : record.end;
    if (!state) return { text, ok: false, why: `the scene's state at the ${a.at} was not read` };
    if (a.stop !== undefined) {
      const stop = (state.stops ?? []).find(s => s.id === a.stop);
      if (!stop || typeof stop.locked !== 'boolean') return { text, ok: false, why: `the page reported no stop "${a.stop}"` };
      if (a.is === 'visited') {
        const ok = a.at === 'end' && (record.visited ?? []).includes(a.stop);
        return { text, ok, why: ok ? '' : 'no visitor got there' };
      }
      const ok = stop.locked === (a.is === 'locked');
      return { text, ok, why: ok ? '' : `it is ${stop.locked ? 'locked' : 'open'}` };
    }
    const door = (state.doorways ?? []).find(d => d.wall === a.doorway && d.opening === (a.opening ?? 0));
    if (!door || typeof door.locked !== 'boolean') return { text, ok: false, why: `the page reported no such doorway of "${a.doorway}"` };
    const ok = door.locked === (a.is === 'locked');
    return { text, ok, why: ok ? '' : `it is ${door.locked ? 'locked' : 'open'}` };
  });
  const steps = record.steps ?? [];
  const ok = asserts.length > 0 && results.every(r => r.ok === true) && steps.every(s => s.ok === true) && record.complete === true;
  return { ok, asserts: results, steps };
}
