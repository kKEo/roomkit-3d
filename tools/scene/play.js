import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { SCENES } from './load.js';
import { CHROMIUM, NOISE, scenesFrom, serveBuilt, stopsFromFiles } from './shots.js';
import { assertProblems, assertText, judgePlay, playAssertsSchema, solutionSchema, stepText } from '../../src/lib/play.js';

/**
 * A walk-through of a scene in the real viewer (`node tools/scene.js play <scene>`; src/lib/play.js says what one
 * is). It starts a sync server of its own on this machine, opens the viewer once per visitor in a headless browser,
 * all in one event, makes the moves of the scene's `solution.json` and holds what `brief.json › play` asserts
 * against what the pages report before the first move and after the last.
 *
 * Nothing of the scene is loaded in this process: its stops and walls are read from its JSON files as they are
 * written, and its own code runs only in the pages, as it does for a visitor. What a page reports is still the
 * scene's own word about itself: a scene's types decide what a click does, so a walk-through shows that the scene
 * can be played through as its builder says, not that the puzzle is a fair one. A person judges that.
 */

const REPO = join(import.meta.dirname, '..', '..');
const DEFAULT_SCENES = join(REPO, 'public', 'scenes');

/** A port nobody listens on right now. */
const freePort = () => new Promise((done, fail) => {
  const s = createNetServer();
  s.once('error', fail).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

/** Roomkit's sync server (server/index.js) on a free port of this machine: `{ url, close }` once it listens. */
async function startSync() {
  const port = await freePort();
  const child = spawn(process.execPath, [join(REPO, 'server', 'index.js')], { env: { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', EMPTY_TTL_MS: '1000' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  child.stderr.on('data', d => { said = (said + d).slice(-2000); });
  const close = () => new Promise(done => { if (child.exitCode != null) return done(); child.once('exit', done); child.kill(); });
  for (const t0 = Date.now(); ;) {
    if (child.exitCode != null) throw new Error(`the sync server did not start: ${said.trim().split('\n').pop() || `it ended with code ${child.exitCode}`}`);
    const up = await new Promise(done => {
      const probe = createNetServer().once('error', () => done(true)).listen(port, '127.0.0.1', () => probe.close(() => done(false)));
    });
    if (up) return { url: `ws://127.0.0.1:${port}`, close };
    if (Date.now() - t0 > 10000) { await close(); throw new Error('the sync server did not start within 10 s'); }
    await new Promise(r => setTimeout(r, 50));
  }
}

const readJson = async (file, what, hint) => {
  let text;
  try { text = await readFile(file, 'utf8'); } catch (e) { throw new Error(`${what} cannot be read (${e.code === 'ENOENT' ? `there is no ${file}` : e.message}): ${hint}`); }
  try { return JSON.parse(text); } catch (e) { throw new Error(`${what} is not JSON (${e.message}): ${hint}`); }
};
const issues = error => error.issues.slice(0, 6).map(i => `${i.path.join('.') || '(top)'}: ${i.message}`).join('; ');

/** A scene's interior walls from scene.json as it is written: `[{ name, openings }]`. */
async function wallsFromFile(dir) {
  const scene = await readJson(join(dir, 'scene.json'), 'scene.json', 'run `node tools/scene.js check` on the scene');
  const walls = Array.isArray(scene?.room?.walls) ? scene.room.walls : [];
  return walls.filter(w => w && typeof w === 'object').map(w => ({ name: typeof w.name === 'string' ? w.name : null, openings: Array.isArray(w.openings) ? w.openings.length : 0 }));
}

/**
 * What a walk-through needs, read and checked before a browser is started: `{ asserts, solution }`. `assert` and
 * `solution` are files to read in place of the scene's own `brief.json › play` and `solution.json`. Rejects with a
 * message that says what to write.
 */
export async function readPlay(name, { assert = null, solution = null } = {}) {
  const dir = join(SCENES, name);
  let raw;
  if (assert) raw = await readJson(assert, 'the assertions', 'a list such as [{ "at": "start", "stop": "exit", "is": "locked" }], or { "play": [ … ] }');
  else raw = (await readJson(join(dir, 'brief.json'), `${name}/brief.json`, 'a walk-through holds the scene against its brief'))?.play;
  if (raw && !Array.isArray(raw) && typeof raw === 'object') raw = raw.play;
  if (raw === undefined) throw new Error(`${assert ?? `${name}/brief.json`} asserts nothing of a walk-through: add "play", such as [{ "at": "start", "stop": "exit", "is": "locked" }, { "at": "end", "stop": "exit", "is": "visited" }]`);
  const asserts = playAssertsSchema.safeParse(raw);
  if (!asserts.success) throw new Error(`"play" in ${assert ?? `${name}/brief.json`} is not a list of assertions (${issues(asserts.error)}); see \`node tools/scene.js keys play\``);
  if (!asserts.data.length) throw new Error(`${assert ?? `${name}/brief.json`} asserts nothing of a walk-through: "play" is empty`);
  const { pois } = await stopsFromFiles(dir);
  const wrong = assertProblems(asserts.data, { stops: pois.map(p => p.id), walls: await wallsFromFile(dir) });
  if (wrong.length) throw new Error(`"play" cannot be judged: ${wrong.map(w => `play.${w.index}: ${w.message}`).join('; ')}`);
  const file = solution ?? join(dir, 'solution.json');
  const moves = solutionSchema.safeParse(await readJson(file, solution ? 'the solution' : `${name}/solution.json`, 'write the moves that play the scene through: { "visitors": 1, "steps": [{ "go": "<stop>" }, { "click": "<object name>", "part": "<part>" }] }'));
  if (!moves.success) throw new Error(`${solution ?? `${name}/solution.json`} is not a solution (${issues(moves.error)}); a step is { "go": "<stop>" }, { "click": "<object>", "part": "<part>", "times": 2 }, { "walk": "<object>" } or { "wait": 500 }, each with "as": <visitor> when several play`);
  const over = moves.data.steps.findIndex(s => (s.as ?? 1) > moves.data.visitors);
  if (over >= 0) throw new Error(`step ${over + 1} of the solution is made by visitor ${moves.data.steps[over].as}, and "visitors" is ${moves.data.visitors}`);
  return { asserts: asserts.data, solution: moves.data };
}

const key = s => JSON.stringify([s.stops, s.doorways, s.shared]);

/**
 * Plays the scene through. Resolves to `{ ok, complete, visitors, steps, asserts, errors, ms }`: each step
 * `{ text, ok, error }`, each assertion `{ text, ok, why, assert }`, `errors` what the pages logged or threw.
 * Rejects when the files are not a walk-through or the browser or the sync server cannot be started.
 */
export async function runPlay(name, { assert = null, solution = null, built = false } = {}) {
  const t0 = Date.now();
  const play = await readPlay(name, { assert, solution });
  let chromium, createServer;
  try { ({ chromium } = await import('playwright')); } catch (e) { throw new Error(`a walk-through needs Playwright from the dev dependencies (npm install): ${e.message}`); }
  if (!built) try { ({ createServer } = await import('vite')); } catch (e) { throw new Error(`a walk-through needs Vite from the dev dependencies (npm install), or the built viewer (--built): ${e.message}`); }
  const vite = built ? null : await createServer({ root: REPO, logLevel: 'error', server: { port: 0, host: '127.0.0.1', open: false }, plugins: SCENES === DEFAULT_SCENES ? [] : [scenesFrom(SCENES)] });
  const more = (process.env.ROOMKIT_CHROMIUM_FLAGS ?? '').split(/\s+/).filter(Boolean);
  let browser, files, sync;
  try {
    sync = await startSync();
    if (vite) await vite.listen(); else files = await serveBuilt(join(REPO, 'dist'), SCENES);
    const base = vite ? vite.resolvedUrls.local[0] : files.base;
    try { browser = await chromium.launch({ args: [...CHROMIUM, ...more] }); } catch (e) { throw new Error(`could not start Chromium (npx playwright install chromium): ${e.message.split('\n')[0]}`); }
    const event = `play-${randomBytes(6).toString('hex')}`, errors = [], pages = [];
    for (let v = 1; v <= play.solution.visitors; v++) {
      // a context each: a visitor has a name, a colour and a session of its own
      const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const page = await context.newPage();
      page.on('console', m => { if (m.type() === 'error' && !NOISE.some(re => re.test(m.text()) || re.test(m.location()?.url ?? ''))) errors.push(m.text().split('\n')[0]); });
      page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
      await page.goto(`${base}?scene=${encodeURIComponent(name)}&play=${v}&event=${event}&sync=${encodeURIComponent(sync.url)}`, { waitUntil: 'load' });
      pages.push(page);
    }
    for (const page of pages) {
      await page.waitForFunction(() => ['ready', 'error'].includes(document.documentElement.dataset.scene), null, { timeout: 90000 });
      if (await page.evaluate(() => document.documentElement.dataset.scene) === 'error') {
        throw new Error(`the viewer could not play ${name}: ${(await page.evaluate(() => window.__roomkit?.error ?? [])).join('; ') || errors.join('; ')}`);
      }
    }
    const read = page => page.evaluate(() => window.__roomkit.play.state());
    /** Every visitor's page shows the same scene: what one did has reached the others. The state, or null after 3 s apart. */
    const settled = async () => {
      for (const t = Date.now(); ;) {
        const all = await Promise.all(pages.map(read));
        if (all.every(s => s.peers === pages.length - 1 && key(s) === key(all[0]))) return all[0];
        if (Date.now() - t > 3000) return null;
        await new Promise(r => setTimeout(r, 60));
      }
    };

    const start = await settled();
    if (!start) throw new Error(`the ${pages.length} visitors did not come to see the same scene: the sync server or a page is not answering`);
    const steps = [], visited = new Set();
    let complete = true;
    for (const s of play.solution.steps) {
      const text = stepText(s), page = pages[(s.as ?? 1) - 1];
      let r = { ok: true };
      try {
        if ('wait' in s) await new Promise(done => setTimeout(done, s.wait));
        else if ('go' in s) {
          r = await page.evaluate(id => window.__roomkit.play.go(id), s.go);
          if (r.ok && s.go != null) visited.add(s.go);
        } else if ('click' in s) {
          for (let i = 0; i < s.times && r.ok; i++) r = await page.evaluate(([n, p]) => window.__roomkit.play.click(n, p), [s.click, s.part ?? null]);
        } else {
          r = await page.evaluate(n => window.__roomkit.play.walk(n), s.walk);
          if (r.ok) {
            await page.bringToFront();
            await page.keyboard.down('KeyW');
            const on = await page.waitForFunction(k => window.__roomkit.play.standing() === k, r.key, { timeout: 12000 }).then(() => true, () => false);
            await page.keyboard.up('KeyW');
            if (!on) r = { ok: false, error: `walking straight ahead from the stop for 12 s did not bring the visitor onto "${s.walk}": turn the stop's camera to look at it over free floor` };
          }
        }
      } catch (e) { r = { ok: false, error: `the page failed: ${e.message.split('\n')[0]}` }; }
      // what this move changed has to reach every visitor before the next one is made
      if (r.ok && !(await settled())) r = { ok: false, error: 'after this move the visitors no longer saw the same scene' };
      steps.push({ text, ok: r.ok === true, ...(r.ok === true ? {} : { error: String(r.error ?? 'it was not made') }) });
      if (r.ok !== true) { complete = false; break; }
    }
    const end = await settled();
    const verdict = judgePlay(play.asserts, { start, end, visited: [...visited], steps, complete: complete && steps.length === play.solution.steps.length });
    const seen = [...new Set(errors)];
    return {
      ok: verdict.ok && seen.length === 0, complete, visitors: pages.length, moves: play.solution.steps.length,
      steps, asserts: verdict.asserts.map((a, i) => ({ ...a, assert: play.asserts[i] })), errors: seen, ms: Date.now() - t0,
    };
  } finally {
    await browser?.close();
    await vite?.close();
    await files?.close();
    await sync?.close();
  }
}

/** A walk-through's result as lines; the last one is the summary. */
export function playLines(name, r) {
  const made = r.steps.filter(s => s.ok).length, held = r.asserts.filter(a => a.ok).length;
  return [
    `${name}: a walk-through by ${r.visitors} visitor${r.visitors === 1 ? '' : 's'}, in ${(r.ms / 1000).toFixed(1)} s`,
    ...r.steps.map((s, i) => (s.ok ? `  move ${i + 1}: ${s.text}` : `  move ${i + 1} FAILED: ${s.text}: ${s.error}`)),
    ...(r.complete ? [] : [`  the ${r.moves - r.steps.length} moves after it were not made`]),
    ...r.asserts.map(a => (a.ok ? `  holds: ${a.text}` : `  FAILS: ${a.text}: ${a.why}`)),
    ...r.errors.map(line => `  error in the page: ${line}`),
    `${name}: the walk-through ${r.ok ? 'holds' : 'does not hold'}: ${made} of ${r.moves} moves made, ${held} of ${r.asserts.length} assertions true${r.errors.length ? `, ${r.errors.length} error${r.errors.length === 1 ? '' : 's'} in the page` : ''}`,
  ];
}

export { assertText };
