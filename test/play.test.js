import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertProblems, assertText, judgePlay, playAssertsSchema, playFrom, solutionSchema, stepText } from '../src/lib/play.js';
import { checkBrief } from '../src/lint/expect.js';
import { buildScene, readerFromMap } from '../src/config/buildScene.js';

const REPO = join(import.meta.dirname, '..');

const state = (stops, doorways = []) => ({ stops: Object.entries(stops).map(([id, locked]) => ({ id, locked })), doorways });
const record = (over = {}) => ({ start: state({ hall: false, exit: true }), end: state({ hall: false, exit: false }), visited: ['hall', 'exit'], steps: [{ text: 'a', ok: true }], complete: true, ...over });
const ASSERTS = playAssertsSchema.parse([{ at: 'start', stop: 'exit', is: 'locked' }, { at: 'end', stop: 'exit', is: 'visited' }]);

describe('a walk-through’s files', () => {
  it('a solution is a list of moves a visitor can make, and nothing else', () => {
    const s = solutionSchema.parse({ steps: [{ go: 'hall' }, { click: 'lamp', part: 'switch', times: 3 }, { as: 2, walk: 'plate' }, { wait: 200 }, { go: null }] });
    expect(s.visitors).toBe(1);
    expect(s.steps.map(stepText)).toEqual(['goes to stop "hall"', 'clicks "switch" of "lamp" 3 times', 'visitor 2 walks onto "plate"', 'wait 200 ms', 'goes to the whole-room view']);
    // no move sets the scene's state
    for (const step of [{ set: 'door:open', value: true }, { go: 'hall', set: 'x' }, { click: 'lamp', times: 0 }, { wait: 60000 }, {}]) expect(solutionSchema.safeParse({ steps: [step] }).success).toBe(false);
    expect(solutionSchema.safeParse({ steps: [] }).success).toBe(false);
    expect(solutionSchema.safeParse({ visitors: 9, steps: [{ go: 'a' }] }).success).toBe(false);
  });

  it('an assertion is about a stop or a doorway, at the start or the end', () => {
    expect(ASSERTS.map(assertText)).toEqual(['at the start, stop "exit" is locked', 'at the end, stop "exit" is visited']);
    expect(playAssertsSchema.safeParse([{ at: 'middle', stop: 'exit', is: 'locked' }]).success).toBe(false);
    expect(playAssertsSchema.safeParse([{ at: 'end', key: 'door:open', is: true }]).success).toBe(false);
    const scene = { stops: ['hall', 'exit'], walls: [{ name: 'door wall', openings: 1 }] };
    expect(assertProblems(ASSERTS, scene)).toEqual([]);
    const wrong = playAssertsSchema.parse([{ at: 'end', stop: 'exti', is: 'open' }, { at: 'start', stop: 'exit', is: 'visited' }, { at: 'end', doorway: 'gate', is: 'open' }, { at: 'end', doorway: 'door wall', opening: 2, is: 'open' }]);
    expect(assertProblems(wrong, scene).map(w => w.index)).toEqual([0, 1, 2, 3]);
  });

  it('the address asks for play mode', () => {
    expect(playFrom('?scene=a')).toBeNull();
    expect(playFrom('?scene=a&play')).toEqual({ visitor: 1 });
    expect(playFrom('?scene=a&play=2')).toEqual({ visitor: 2 });
  });
});

describe('the verdict of a walk-through', () => {
  it('holds when every move was made and every assertion is true', () => {
    const v = judgePlay(ASSERTS, record());
    expect(v.ok).toBe(true);
    expect(v.asserts.map(a => a.ok)).toEqual([true, true]);
  });

  it('does not hold on a false assertion, and says what is so instead', () => {
    const v = judgePlay(ASSERTS, record({ start: state({ hall: false, exit: false }) }));
    expect(v.ok).toBe(false);
    expect(v.asserts[0]).toMatchObject({ ok: false, why: 'it is open' });
    expect(judgePlay(ASSERTS, record({ visited: ['hall'] })).asserts[1]).toMatchObject({ ok: false, why: 'no visitor got there' });
  });

  it('does not hold when a move failed or the moves were not all made, whatever the assertions say', () => {
    expect(judgePlay(ASSERTS, record({ steps: [{ text: 'a', ok: false, error: 'refused' }] })).ok).toBe(false);
    expect(judgePlay(ASSERTS, record({ complete: false })).ok).toBe(false);
    expect(judgePlay(ASSERTS, record({ complete: undefined })).ok).toBe(false);
  });

  it('passes nothing it was not told: no state, a stop the page left out, a value that is not true or false, no assertions', () => {
    expect(judgePlay(ASSERTS, record({ start: null })).ok).toBe(false);
    expect(judgePlay(ASSERTS, record({ start: state({ hall: false }) })).asserts[0].ok).toBe(false);
    expect(judgePlay(ASSERTS, record({ start: { stops: [{ id: 'exit', locked: 'yes' }] } })).asserts[0].ok).toBe(false);
    expect(judgePlay([], record()).ok).toBe(false);
    const door = playAssertsSchema.parse([{ at: 'end', doorway: 'gate', is: 'open' }]);
    expect(judgePlay(door, record()).ok).toBe(false);
    expect(judgePlay(door, record({ end: state({}, [{ wall: 'gate', opening: 0, locked: false }]) })).ok).toBe(true);
  });
});

describe('the brief’s `play`', () => {
  const files = new Map(Object.entries({
    'scene.json': JSON.stringify({ room: { width: 20, height: 8, depth: 30 }, poi: ['poi/a.json'] }),
    'poi/a.json': JSON.stringify({ id: 'hall', label: 'Hall', objects: [{ type: 'pedestal', name: 'plinth', at: { centre: true } }], camera: { position: [0, 3, 12], target: [0, 2, 0] }, content: { blocks: [{ type: 'heading', text: 'Hall' }] } }),
  }));
  const brief = play => JSON.stringify({ text: 'a hall', expect: [], play });
  it('is checked without a browser: a stop that does not exist is an error', async () => {
    const { scene, pois } = await buildScene({ name: 's', read: readerFromMap(files), resolveUrl: p => p });
    expect(checkBrief(scene, pois, brief([{ at: 'start', stop: 'hall', is: 'open' }])).findings).toEqual([]);
    const bad = checkBrief(scene, pois, brief([{ at: 'start', stop: 'exit', is: 'locked' }])).findings;
    expect(bad).toHaveLength(1);
    expect(bad[0]).toMatchObject({ level: 'error', code: 'EXPECT_INVALID', path: 'play.0' });
    expect(checkBrief(scene, pois, brief('yes')).findings[0]).toMatchObject({ code: 'EXPECT_INVALID', path: 'play' });
  });
});

// The real thing needs Playwright's Chromium; where it is not installed these are skipped.
let chromiumPath = null;
try { chromiumPath = (await import('playwright')).chromium.executablePath(); } catch { /* no Playwright */ }
const browser = !!chromiumPath && existsSync(chromiumPath);

describe.skipIf(!browser)('playing the escape room in the real viewer', () => {
  let root;
  const play = (...args) => {
    const r = spawnSync(process.execPath, [join(REPO, 'tools', 'scene.js'), 'play', 'escape-room', '--json', ...args],
      { env: { PATH: process.env.PATH, HOME: process.env.HOME, ROOMKIT_SCENES: root, ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH } : {}) }, encoding: 'utf8', timeout: 170_000 });
    let out = null;
    try { out = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* said below */ }
    return { code: r.status, out, text: r.stdout + r.stderr };
  };
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'roomkit-play-'));
    await mkdir(join(root, 'escape-room'), { recursive: true });
    await cp(join(REPO, 'public', 'scenes', 'escape-room'), join(root, 'escape-room'), { recursive: true });
    await writeFile(join(root, 'index.json'), '["escape-room"]\n');
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  it('two visitors solve it: every move is made and the exit, locked at the start, is reached', () => {
    const r = play();
    expect(r.out, r.text).toMatchObject({ ok: true, complete: true, visitors: 2 });
    expect(r.code).toBe(0);
    expect(r.out.asserts.map(a => a.ok)).toEqual([true, true, true, true, true, true]);
  }, 180_000);

  it('a solution that leaves a puzzle out is stopped at the lock, and the walk-through does not hold', async () => {
    const solution = JSON.parse(await readFile(join(root, 'escape-room', 'solution.json'), 'utf8'));
    // the third dial is left one short of the code
    solution.steps = solution.steps.map(s => (s.part === 'dial 3' ? { ...s, times: 2 } : s));
    const file = join(root, 'short.json');
    await writeFile(file, JSON.stringify(solution));
    const r = play(`--solution=${file}`);
    expect(r.code, r.text).toBe(1);
    expect(r.out).toMatchObject({ ok: false, complete: false });
    const failed = r.out.steps.find(s => !s.ok);
    expect(failed.text).toBe('goes to stop "plate-west"');
    expect(failed.error).toMatch(/the viewer refused: Locked/);
    expect(r.out.asserts.at(-1)).toMatchObject({ ok: false, why: 'no visitor got there' });
  }, 180_000);

  it('a click on something of a stop the visitor is not at is not a move', async () => {
    const file = join(root, 'reach.json');
    await writeFile(file, JSON.stringify({ steps: [{ click: 'glyph console', part: 'cone button' }] }));
    const r = play(`--solution=${file}`);
    expect(r.code, r.text).toBe(1);
    expect(r.out.steps[0].error).toMatch(/belongs to stop "glyphs".*go there first/);
  }, 180_000);
});
