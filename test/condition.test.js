import { describe, it, expect, beforeEach } from 'vitest';
import { conditionMet, conditionKeys, conditionSchema, lockSchema, describeCondition, sameValue } from '../src/lib/condition.js';
import { collide, roomColliders } from '../src/lib/collide.js';
import { withFootprint } from '../src/lib/footprint.js';
import { getShared, setShared, clearShared, resetShared, sharedKeys } from '../src/net/shared.js';
import { hold } from '../src/net/held.js';
import { isMet } from '../src/net/condition.js';
import { useStore } from '../src/state/store.js';
import { runAction, actionSchema } from '../src/actions/registry.js';
import { blockSchema } from '../src/ui/blocks/schema.js';
import { poiSchema } from '../src/config/schema.js';
import { inspectScene, readerFromMap } from '../src/config/buildScene.js';
import { lintScene } from '../src/lint/rules.js';

const state = (shared = {}, held = []) => ({ shared: k => shared[k] ?? null, held: k => held.includes(k) });

describe('conditionMet', () => {
  it('holds when every shared key has its value and every held key is held', () => {
    const c = { shared: { 'lock:open': true, code: [3, 1, 4] }, held: ['plate:a'] };
    expect(conditionMet(c, state({ 'lock:open': true, code: [3, 1, 4] }, ['plate:a']))).toBe(true);
    expect(conditionMet(c, state({ 'lock:open': true, code: [3, 1, 5] }, ['plate:a']))).toBe(false);
    expect(conditionMet(c, state({ 'lock:open': true, code: [3, 1, 4] }, []))).toBe(false);
  });

  it('counts a key nobody set as null, turns round with `not`, and holds without a condition', () => {
    expect(conditionMet({ shared: { k: null } }, state())).toBe(true);
    expect(conditionMet({ shared: { k: false } }, state())).toBe(false);
    expect(conditionMet({ shared: { k: true }, not: true }, state())).toBe(true);
    expect(conditionMet(undefined, state())).toBe(true);
    expect(conditionMet({}, state())).toBe(true);
  });

  it('compares JSON values deeply', () => {
    expect(sameValue({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameValue([1], { 0: 1 })).toBe(false);
    expect(sameValue(undefined, null)).toBe(true);
  });

  it('names its keys and reads in words', () => {
    const c = { shared: { 'lock:open': true }, held: ['p'] };
    expect(conditionKeys(c)).toEqual({ shared: ['lock:open'], held: ['p'] });
    expect(describeCondition(c)).toBe('lock:open is true and p is held');
    expect(describeCondition({ ...c, not: true })).toBe('not (lock:open is true and p is held)');
  });

  it('is strict about its keys', () => {
    expect(conditionSchema.safeParse({ shard: {} }).success).toBe(false);
    expect(lockSchema.parse({ held: ['a'], message: 'Shut' })).toEqual({ held: ['a'], message: 'Shut' });
  });
});

describe('conditions on the live state, and reset', () => {
  beforeEach(() => resetShared());

  it('read the page\'s shared values and holds outside an event', () => {
    const c = { shared: { 'g:open': true }, held: ['g:plate'] };
    expect(isMet(c)).toBe(false);
    setShared('g:open', true);
    const release = hold('g:plate');
    expect(isMet(c)).toBe(true);
    release();
    expect(isMet(c)).toBe(false);
  });

  it('reset clears keys and prefixes back to their initial value', () => {
    setShared('g:0', 3); setShared('g:1', 1); setShared('other', 'x');
    expect(sharedKeys().sort()).toEqual(['g:0', 'g:1', 'other']);
    expect(clearShared([], ['g:'])).toBe(2);
    expect(getShared('g:0', 0)).toBe(0);
    expect(getShared('other')).toBe('x');
    runAction(actionSchema.parse({ type: 'reset', keys: ['other'] }), { notify: () => {}, scene: { ui: {} } });
    expect(getShared('other', 'none')).toBe('none');
    expect(actionSchema.safeParse({ type: 'reset' }).success).toBe(false);
  });
});

describe('locks and `when` in the scene files', () => {
  it('a stop takes a lock, a doorway takes a lock, a block takes `when`', () => {
    const poi = poiSchema.parse({ id: 'v', label: 'V', objects: [{ type: 'door' }], lock: { shared: { a: true }, message: 'Shut' }, content: { blocks: [{ type: 'markdown', text: 'x', when: { shared: { a: true } } }] } });
    expect(poi.lock).toEqual({ shared: { a: true }, message: 'Shut' });
    expect(poi.content.blocks[0].when).toEqual({ shared: { a: true } });
    expect(blockSchema.parse({ type: 'list', data: [{ title: 't' }], when: { held: ['p'] } }).when).toEqual({ held: ['p'] });
    expect(blockSchema.safeParse({ type: 'list', data: [{ title: 't' }], when: { hold: ['p'] } }).success).toBe(false);
  });

  it('a doorway takes a lock, and a door may stand in a locked doorway', async () => {
    const files = new Map(Object.entries({
      'scene.json': JSON.stringify({ room: { width: 20, height: 8, depth: 20, lights: [[-5, 7.6, 0], [5, 7.6, 0]], walls: [{ name: 'split', from: [0, -10], to: [0, 10], openings: [{ along: 0.5, lock: { held: ['p'] } }] }] }, poi: ['poi/a.json'] }),
      'poi/a.json': JSON.stringify({ id: 'a', label: 'A', objects: [{ type: 'bench', name: 'bench', position: [0, 0, 0], rotation: [0, 90, 0], props: { width: 1 } }], camera: { position: [-5, 2, 4], target: [0, 0.5, 0] }, actions: undefined, content: { blocks: [{ type: 'heading', text: 'A' }] } }),
    }));
    const built = await inspectScene({ name: 's', read: readerFromMap(files), resolveUrl: p => `/s/${p}` });
    expect(built.scene.room.walls[0].openings[0].lock).toEqual({ held: ['p'] });
    const findings = await lintScene(built, { files, exists: async p => files.has(p) });
    expect(findings.map(f => f.code)).not.toContain('OPENING_BLOCKED');
  });
});

describe('a locked doorway', () => {
  const room = withFootprint({ width: 20, depth: 20, height: 7, pillars: [], walls: [{ name: 'd', from: [-10, 0], to: [10, 0], thickness: 0.2, openings: [{ along: 0.5, width: 1.4, height: 2.4, lock: { shared: { open: true } } }] }] });
  const v = (x, y, z) => ({ x, y, z });

  it('is solid to a flying camera until its lock opens', () => {
    let open = false;
    const c = { ...roomColliders(room), isOpen: lock => conditionMet(lock, state({ open })) };
    expect(collide(c, v(0, 1.5, -2), v(0, 1.5, 2)).z).toBeLessThan(0);
    open = true;
    expect(collide(c, v(0, 1.5, -2), v(0, 1.5, 2)).z).toBeCloseTo(2);
  });

  it('is solid by default, when nothing tells the colliders how locks stand', () => {
    expect(collide(roomColliders(room), v(0, 1.5, -2), v(0, 1.5, 2)).z).toBeLessThan(0);
  });
});

describe('goTo a locked stop', () => {
  beforeEach(() => {
    resetShared();
    useStore.setState(useStore.getInitialState(), true);
    useStore.getState().setLoaded({ name: 's', ui: { locked: 'Locked' }, effects: { markers: true, ease: 'quint', parallax: 0, warp: 0 } }, [
      { id: 'a', label: 'A', camera: { position: [0, 2, 5], target: [0, 2, 0] } },
      { id: 'b', label: 'B', lock: { shared: { key: true }, message: 'Solve the lock' }, camera: { position: [0, 2, 5], target: [0, 2, 0] } },
    ]);
  });

  it('stays where it is and says why, until the lock opens', () => {
    const st = useStore.getState;
    st().goTo('a');
    st().goTo('b');
    expect(st().current).toBe('a');
    expect(st().notice.text).toBe('Solve the lock');
    setShared('key', true);
    st().goTo('b');
    expect(st().current).toBe('b');
  });
});

describe('scene checks for locks and conditions', () => {
  // a room split by a wall with a doorway; stop "a" in the north half, stop "b" in the south half
  const folder = ({ opening = {}, a = {}, b = {}, camera } = {}) => new Map(Object.entries({
    'scene.json': JSON.stringify({ room: { width: 20, height: 8, depth: 20, lights: [[-5, 7.6, -5], [5, 7.6, 5]], walls: [{ name: 'split', from: [-10, 0], to: [10, 0], openings: [{ along: 0.5, ...opening }] }] }, ...(camera ? { camera } : {}), poi: ['poi/a.json', 'poi/b.json'] }),
    'poi/a.json': JSON.stringify({ id: 'a', label: 'A', objects: [{ type: 'controlDesk', name: 'desk', position: [-4, 0, -6], props: { switch: { key: 'power' } } }], content: { blocks: [{ type: 'heading', text: 'A' }] }, ...a }),
    'poi/b.json': JSON.stringify({ id: 'b', label: 'B', objects: [{ type: 'bench', name: 'bench', position: [5, 0, 6], actions: { bench: { type: 'toggle', key: 'bench:on' } } }], content: { blocks: [{ type: 'heading', text: 'B' }] }, ...b }),
  }));
  const run = async files => {
    const built = await inspectScene({ name: 's', read: readerFromMap(files), resolveUrl: p => `/s/${p}` });
    expect(built.errors).toEqual([]);
    return (await lintScene(built, { files, exists: async p => files.has(p) })).filter(f => /^(KEY|LOCK)_/.test(f.code));
  };

  it('accept keys written by an action or declared by a type\'s meta', async () => {
    const files = folder({ opening: { lock: { shared: { power: false } } }, b: { lock: { shared: { 'bench:on': true } }, content: { blocks: [{ type: 'markdown', text: 'x', when: { shared: { power: true } } }] } } });
    expect(await run(files)).toEqual([]);
  });

  it('name a shared key nothing writes, with the key that was probably meant', async () => {
    const [f, g] = await run(folder({ b: { lock: { shared: { 'bench:of': true } }, content: { blocks: [{ type: 'markdown', text: 'x', when: { shared: { nothing: 1 } } }] } } }));
    expect(f).toMatchObject({ code: 'KEY_UNWRITTEN', file: 's/poi/b.json', path: 'lock.shared.bench:of' });
    expect(f.hint).toMatch(/did you mean "bench:on"/);
    expect(g).toMatchObject({ code: 'KEY_UNWRITTEN', path: 'content.blocks.0.when.shared.nothing' });
  });

  it('name a held key nothing holds, a locked first page and a scene with every stop locked', async () => {
    const lock = { held: ['plate'] };
    const codes = (await run(folder({ opening: { lock }, a: { lock }, b: { lock }, camera: { start: 'a' } }))).map(f => f.code).sort();
    expect(codes).toEqual(['KEY_UNHELD', 'KEY_UNHELD', 'KEY_UNHELD', 'LOCK_ALL', 'LOCK_START']);
  });
});
