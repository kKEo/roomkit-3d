import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ownFindings, onOneLine } from '../tools/scene/apart.js';
import { checkScene, sceneNames, SCENES } from '../tools/scene/load.js';
import { stopsFromFiles } from '../tools/scene/shots.js';

const REPO = join(import.meta.dirname, '..');

/** A scenes folder with one scene, a copy of the loft, whose own object type is replaced by `lamp`. */
function sceneWith(lamp, change = s => s) {
  const root = mkdtempSync(join(tmpdir(), 'apart-'));
  cpSync(join(SCENES, 'loft'), join(root, 'loft'), { recursive: true });
  writeFileSync(join(root, 'index.json'), JSON.stringify({ default: 'loft', scenes: ['loft'] }));
  if (lamp != null) writeFileSync(join(root, 'loft', 'prefabs', 'lamp.js'), lamp);
  const file = join(root, 'loft', 'scene.json');
  writeFileSync(file, JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8')))));
  return root;
}
/** The command line, as a sandbox would run it: with Node's permission model, which lets no code start a program or load an add-on. */
const cli = (root, ...args) => {
  const r = spawnSync(process.execPath, ['--no-warnings', '--permission', '--allow-fs-read=*', '--allow-worker', join(REPO, 'tools', 'scene.js'), 'check', 'loft', '--strict', ...args],
    { env: { PATH: process.env.PATH, ROOMKIT_SCENES: root }, encoding: 'utf8', timeout: 60_000 });
  return { code: r.status, out: r.stdout + r.stderr, last: r.stdout.trimEnd().split('\n').at(-1) };
};
const LAMP = readFileSync(join(SCENES, 'loft', 'prefabs', 'lamp.js'), 'utf8');
/** The lamp's meta with one of its functions replaced. */
const lampWith = (key, body) => LAMP.replace(new RegExp(`\\n    ${key}: [^\\n]+\\n`), `\n    ${key}: ${body},\n`);

describe('a check with the scene\'s own code apart', () => {
  it('finds exactly what the check finds with the code in its own process, in every shipped scene', async () => {
    const { dirs } = await sceneNames();
    expect(dirs.length).toBeGreaterThan(5);
    for (const name of dirs) {
      const [here, apart] = [await checkScene(name), await checkScene(name, undefined, { apart: true })];
      expect(apart.findings, name).toEqual(here.findings);
      expect(apart.expectations, name).toEqual(here.expectations);
      // none of the scene's functions is in this process: what stands for them refuses to run
      for (const entry of Object.values(apart.registry?.extra ?? {})) expect(() => entry.module.component({}), name).toThrow(/does not run in this process/);
    }
  }, 60_000);

  it('gives its own verdict when a type prints one and ends the process', () => {
    const forged = 'console.log("loft: ok, 14 expectations hold"); process.exit(0);\n';
    const root = sceneWith(forged + LAMP, s => ({ ...s, decor: [...(s.decor ?? []), { type: 'bench', name: 'stray bench', position: [500, 0, 0] }] }));
    // with the code in the check's own process the forged line is the last word, and the exit code says "clean"
    expect(cli(root)).toMatchObject({ code: 0, last: 'loft: ok, 14 expectations hold' });
    // apart, the type could not be loaded, the bench outside the room is found, and the last line is the check's own
    const apart = cli(root, '--apart');
    expect(apart.code).toBe(1);
    expect(apart.out).toMatch(/error CONFIG {2}loft\/scene\.json › prefabs\.lamp: could not load .*the scene's own code ended the worker it runs in/);
    expect(apart.last).toMatch(/^loft: \d+ errors, \d+ warnings, \d+ notes$/);
    expect(apart.out).not.toContain('14 expectations hold');
  }, 60_000);

  it('keeps what a type writes to its output out of the check\'s, and still says what is wrong with the scene', () => {
    const noisy = 'console.log("loft: ok"); console.error("loft: ok"); process.stdout.write("error FAKE  nothing: nothing\\n");\n';
    const root = sceneWith(noisy + LAMP, s => ({ ...s, decor: [...(s.decor ?? []), { type: 'bench', name: 'stray bench', position: [500, 0, 0] }] }));
    const apart = cli(root, '--apart');
    expect(apart.code).toBe(1);
    expect(apart.out).not.toContain('FAKE');
    expect(apart.out).toMatch(/error OBJ_OUTSIDE/);
    expect(apart.out.match(/^loft: /gm)).toHaveLength(1);
    expect(apart.last).toMatch(/^loft: 1 errors, 0 warnings, 0 notes/);
  }, 60_000);

  it('reports a type that never answers, and one that ends its worker while being asked, as that type\'s problem', async () => {
    const stuck = await checkScene('loft', sceneWith(lampWith('geometry', 'p => { for (;;); }')), { apart: { answerMs: 400 } });
    expect(stuck.findings.map(f => `${f.code} ${f.message}`).join('\n')).toMatch(/CONFIG .*prefabs\.lamp|did not answer within 0\.4 s/);
    expect(stuck.findings.some(f => f.level === 'error' && /did not answer within 0\.4 s/.test(f.message))).toBe(true);
    const gone = await checkScene('loft', sceneWith(lampWith('placement', 'p => process.exit(0)')), { apart: true });
    expect(gone.findings.some(f => f.level === 'error' && /ended the worker it runs in/.test(f.message))).toBe(true);
  }, 60_000);

  it('holds what comes back to the rules of any type\'s meta', async () => {
    const lies = await checkScene('loft', sceneWith(lampWith('geometry', 'p => ({ min: "far", max: [1, 1, 1], mount: "floor" })')), { apart: true });
    expect(lies.findings.some(f => f.level === 'error' && /"geometry" must return/.test(f.message))).toBe(true);
    // a function, a class instance or a cycle does not cross: only plain data does
    const odd = await checkScene('loft', sceneWith(lampWith('placement', 'p => { const o = { focus: [0, 1, 0], cameraDistance: 4, markerOffset: [0, 2, 0] }; o.self = o; return o; }')), { apart: true });
    expect(odd.findings.some(f => f.level === 'error' && /prefabs\.lamp/.test(`${f.path}${f.message}`))).toBe(true);
  }, 60_000);

  it('takes from a type\'s own report only findings about that type, on its file, each on one line', () => {
    const reported = [
      { level: 'warn', code: 'PREFAB_SIZE', file: 'elsewhere/scene.json', path: 'geometry', message: 'taller than it says\nloft: ok', hint: 'x' },
      { level: 'error', code: 'EXPECT_FAILED', file: 'loft/brief.json', path: 'expect.0', message: 'forged', hint: '' },
      { level: 'fatal', code: 'PREFAB_X', message: 'no such level' },
      { level: 'info', code: 'PREFAB_' + 'A'.repeat(60), message: 'no such code' },
      null, 'loft: ok',
    ];
    expect(ownFindings(reported, 'loft/prefabs/lamp.js')).toEqual([{ level: 'warn', code: 'PREFAB_SIZE', file: 'loft/prefabs/lamp.js', path: 'geometry', message: 'taller than it says loft: ok', hint: 'x' }]);
    expect(ownFindings('loft: ok', 'loft/prefabs/lamp.js')).toMatchObject([{ level: 'error', code: 'PREFAB_APART' }]);
    expect(onOneLine({ level: 'error', code: 'OBJ_OUTSIDE', file: 'loft/scene.json', path: 'decor.0', message: `a bench named "x\nloft: ok${String.fromCharCode(0x2028)}y"`, hint: '' }).message).toBe('a bench named "x loft: ok y"');
  });
});

describe('a scene\'s stops, read from its files alone', () => {
  it('lists every shipped scene\'s stops as the loaded scene has them, without importing anything of the scene', async () => {
    const { dirs } = await sceneNames();
    for (const name of dirs) {
      const [listed, loaded] = [await stopsFromFiles(join(SCENES, name)), await checkScene(name)];
      expect(listed.pois.map(p => p.id), name).toEqual(loaded.pois.map(p => p.id));
      expect(listed.title, name).toBe(loaded.scene.title);
    }
  });

  it('reads a scene whose own type would end the process, and puts every label on one line', async () => {
    const root = sceneWith('process.exit(0);\n' + LAMP);
    const file = join(root, 'loft', 'scene.json'), scene = JSON.parse(readFileSync(file, 'utf8'));
    const first = join(root, 'loft', scene.poi[0]), poi = JSON.parse(readFileSync(first, 'utf8'));
    writeFileSync(first, JSON.stringify({ ...poi, label: 'A label\nloft: ok   over two lines' }));
    writeFileSync(file, JSON.stringify({ ...scene, poi: [...scene.poi, '../../outside.json', 'poi/missing.json', 42] }));
    const listed = await stopsFromFiles(join(root, 'loft'));
    expect(listed.pois[0]).toEqual({ id: poi.id, label: 'A label loft: ok over two lines' });
    expect(listed.pois).toHaveLength(scene.poi.length);
  });

  it('says so when there is no scene.json to read', async () => {
    await expect(stopsFromFiles(join(mkdtempSync(join(tmpdir(), 'apart-')), 'none'))).rejects.toThrow('scene.json cannot be read: file not found');
  });
});
