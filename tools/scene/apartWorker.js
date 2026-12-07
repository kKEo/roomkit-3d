// The other side of tools/scene/apart.js: the one place a scene's own modules are imported when a check runs
// "apart". It answers with plain data only. Nothing here is trusted by the process that asks: what it says about a
// type is held to the rules of src/prefabs/registry.js there.
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { workerData } from 'node:worker_threads';
import { META_SDK } from '../../src/prefabs/metaSdk.js';
import { loadPrefab } from '../../src/config/buildScene.js';
import { lintPrefab } from '../../src/lint/prefabRules.js';

const { port, signal } = workerData;
const modules = new Map(), metas = new Map();
/** Plain data: what survives JSON. A function, a class instance or a cycle does not cross. */
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isFn = v => typeof v === 'function';

const handlers = {
  async import(url) {
    const mod = await import(url);
    modules.set(url, mod);
    return { functions: Object.keys(mod).filter(k => isFn(mod[k])) };
  },
  meta(url) {
    const meta = modules.get(url).meta(META_SDK);
    metas.set(url, meta);
    if (!meta || typeof meta !== 'object') return { isObject: false };
    const { media, title, blurb, glyph, requires } = meta;
    return {
      isObject: true,
      fields: plain({ media, title, blurb, glyph, requires }),
      hotspots: Array.isArray(meta.hotspots) ? plain(meta.hotspots) : undefined,
      has: {
        schema: isFn(meta.schema?.safeParse), placement: isFn(meta.placement), geometry: isFn(meta.geometry), solids: isFn(meta.solids), keys: isFn(meta.keys),
        hotspots: isFn(meta.hotspots) ? 'function' : Array.isArray(meta.hotspots) ? 'list' : meta.hotspots == null ? null : 'other',
      },
    };
  },
  call(url, name, props) {
    const meta = metas.get(url);
    if (name === 'schema.safeParse') {
      const r = meta.schema.safeParse(props);
      return r.success ? { success: true, data: plain(r.data) } : { success: false, issues: r.error.issues.map(i => ({ path: plain(i.path) ?? [], message: String(i.message) })) };
    }
    if (!['placement', 'hotspots', 'geometry', 'solids', 'keys'].includes(name)) throw new Error(`a type's meta has no "${name}" to ask for`);
    return plain(meta[name](props));
  },
  /** The type's own check, with the real module: it is rendered and measured here, and only the findings go back. */
  async lint({ type, path, file, sceneUrl }) {
    const resolveUrl = p => new URL(p, sceneUrl).href;
    const entry = await loadPrefab(type, path, { resolveUrl, loadModule: url => import(url) });
    const source = await readFile(fileURLToPath(resolveUrl(path)), 'utf8').catch(() => null);
    const exists = p => stat(fileURLToPath(resolveUrl(p))).then(s => s.isFile(), () => false);
    return plain(await lintPrefab({ type, entry, file, source, sceneUrl, exists }));
  },
};

// A scene's code may end this worker (`process.exit`). Whoever is waiting for an answer is told at once; a worker
// that goes without this word is noticed too, only later, when the wait runs out.
process.on('exit', () => {
  port.postMessage({ id: 0, gone: true });
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});

port.on('message', async ({ id, method, args }) => {
  let reply;
  try {
    if (!Object.hasOwn(handlers, method)) throw new Error(`there is no "${method}" to ask for`);
    reply = { id, ok: true, value: await handlers[method](...args) };
  } catch (e) {
    reply = { id, ok: false, error: String(e?.message ?? e).slice(0, 500) };
  }
  port.postMessage(reply);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
