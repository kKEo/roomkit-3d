// A scene may bring code of its own: object types (`scene.json › prefabs`) and feed transforms. Whoever wrote the
// scene wrote that code, and a check that loads it into its own process lets it print the check's verdict, or end
// the process with the exit code of a clean scene. "Apart" keeps it out: the scene's modules are imported only in
// a worker thread (tools/scene/apartWorker.js), and this process asks the worker for plain data: what a type's
// functions give for some props. What comes back is held to the same rules as any type's meta, here.
//
// A worker cannot end this process with a code of its choice, and what it writes to its own output streams is
// dropped. It can still write to the process's file descriptors and start programs, so run a check that must be
// trusted with Node's permission model as well: `node --permission --allow-fs-read=* --allow-worker tools/scene.js …`.
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';

/** How long one answer may take: a function of a type's meta, in milliseconds. */
const ANSWER_MS = 10_000;
/** How long an import or a type's own check may take. */
const WORK_MS = 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Opens a worker for one scene's code. `loadModule(url)` is what `buildScene` takes: it gives a stand-in for the
 * module whose functions ask the worker. `lint(args)` runs a type's own check (src/lint/prefabRules.js) in the
 * worker and gives its findings as data. `close()` ends the worker.
 */
export function openApart({ answerMs = ANSWER_MS, workMs = WORK_MS } = {}) {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const { port1: port, port2 } = new MessageChannel();
  // No environment is handed over, and the worker's own output streams are taken and never read out.
  const worker = new Worker(new URL('./apartWorker.js', import.meta.url), { workerData: { port: port2, signal }, transferList: [port2], stdout: true, stderr: true, env: {} });
  worker.stdout.resume();
  worker.stderr.resume();
  worker.unref();
  let dead = null;
  worker.on('error', e => { dead ??= `the scene's own code broke the worker it runs in: ${String(e?.message ?? e).slice(0, 200)}`; });
  worker.on('exit', () => { dead ??= 'the scene\'s own code ended the worker it runs in'; });
  let seq = 0;
  const give = up => { dead ??= up; worker.terminate(); throw new Error(dead); };
  const answer = m => { if (m.ok) return m.value; throw new Error(m.error); };
  // Several questions may be open at once (a scene's modules are imported side by side): every answer that has
  // arrived is kept until the one who asked takes it.
  const arrived = new Map();
  const take = id => {
    for (let m; (m = receiveMessageOnPort(port)?.message);) {
      if (m.gone) dead ??= 'the scene\'s own code ended the worker it runs in';
      else arrived.set(m.id, m);
    }
    const mine = arrived.get(id);
    arrived.delete(id);
    return mine;
  };

  /** Asks and waits, without giving the event loop a turn: for what synchronous code needs, such as `schema.safeParse`. */
  const ask = (method, args) => {
    if (dead) throw new Error(dead);
    const id = ++seq, until = Date.now() + answerMs;
    Atomics.store(signal, 0, 0);
    port.postMessage({ id, method, args });
    for (;;) {
      const m = take(id);
      if (m) return answer(m);
      if (dead) throw new Error(dead);
      const left = until - Date.now();
      if (left <= 0) give(`the scene's own code did not answer within ${answerMs / 1000} s`);
      // Woken by the worker when it has answered; the short wait also notices a worker that died without a word.
      Atomics.wait(signal, 0, 0, Math.min(left, 50));
      Atomics.store(signal, 0, 0);
      if (dead) throw new Error(dead);
    }
  };

  /** Asks and waits with the event loop running: for an import, and for a type's own check. */
  const work = async (method, args) => {
    if (dead) throw new Error(dead);
    const id = ++seq, until = Date.now() + workMs;
    port.postMessage({ id, method, args });
    for (;;) {
      const m = take(id);
      if (m) return answer(m);
      if (dead) throw new Error(dead);
      if (Date.now() > until) give(`the scene's own code did not finish within ${workMs / 1000} s`);
      await sleep(5);
    }
  };

  /** A stand-in for a type's meta: plain fields as the worker gave them, and functions that ask the worker. */
  const metaOf = url => {
    const d = ask('meta', [url]);
    if (!d?.isObject) return null;
    const fn = name => props => ask('call', [url, name, props]);
    return {
      ...d.fields,
      ...(d.has.schema ? { schema: { safeParse(props) { const r = fn('schema.safeParse')(props); return r.success ? { success: true, data: r.data } : { success: false, error: { issues: r.issues } }; } } } : {}),
      ...(d.has.placement ? { placement: fn('placement') } : {}),
      ...(d.has.hotspots === 'function' ? { hotspots: fn('hotspots') } : d.has.hotspots === 'list' ? { hotspots: d.hotspots } : {}),
      ...(d.has.geometry ? { geometry: fn('geometry') } : {}),
      ...(d.has.solids ? { solids: fn('solids') } : {}),
      ...(d.has.keys ? { keys: fn('keys') } : {}),
    };
  };

  return {
    async loadModule(url) {
      const { functions } = await work('import', [url]);
      // What the loader looks at: which functions the module exports. None of them runs in this process.
      const mod = Object.create(null);
      for (const name of functions) mod[name] = () => { throw new Error(`"${name}" of ${url} belongs to the scene and does not run in this process`); };
      if (functions.includes('meta')) mod.meta = () => metaOf(url);
      return mod;
    },
    lint: args => work('lint', [args]),
    close: () => { dead ??= 'closed'; return worker.terminate(); },
  };
}

// Every character that ends a line, the two Unicode separators among them (written by their numbers on purpose).
const LINE_ENDS = new RegExp(`[\\r\\n${String.fromCharCode(0x2028, 0x2029)}]+`, 'g');
const oneLine = (s, max = 600) => String(s ?? '').replace(LINE_ENDS, ' ').slice(0, max);

/**
 * A type's own findings, as the worker reported them, cut down to what such a report may say: findings about that
 * one type (`PREFAB_…`), on its own file, each on one line. Anything else in the report is left out.
 */
export function ownFindings(reported, file) {
  if (!Array.isArray(reported)) return [{ level: 'error', code: 'PREFAB_APART', file, path: '', message: 'the type\'s own check gave no list of findings', hint: 'run `node tools/scene.js prefab check` on it' }];
  return reported.slice(0, 200)
    .filter(f => f && typeof f === 'object' && ['error', 'warn', 'info'].includes(f.level) && typeof f.code === 'string' && /^PREFAB_[A-Z0-9_]{1,40}$/.test(f.code))
    .map(f => ({ level: f.level, code: f.code, file, path: oneLine(f.path, 200), message: oneLine(f.message), hint: oneLine(f.hint) }));
}

/** A finding with every text on one line, so that nothing a scene's files say can pass for a line of the check's own. */
export const onOneLine = f => ({ ...f, file: oneLine(f.file, 300), path: oneLine(f.path, 300), message: oneLine(f.message, 1200), hint: oneLine(f.hint, 1200) });
