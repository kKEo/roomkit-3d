import { z } from 'zod';

/**
 * A condition on the state a shared event holds: what a locked stop (`poi.lock`), a locked doorway
 * (`room.walls[].openings[].lock`) and a panel block shown only sometimes (`when`) wait for. Pure: no React, no
 * network, so the loader, the scene checks and the viewer read it alike. The viewer binds it to the live state in
 * src/net/condition.js.
 *
 * `{ "shared": { "lock:open": true }, "held": ["plate:west"], "not": false }` is met when every shared key has that
 * value (a key nobody set counts as null) and every held key is held by somebody; `not` turns the answer round.
 */
export const conditionSchema = z.strictObject({
  shared: z.record(z.string().min(1).max(200), z.any()).optional().describe('shared key → the value it must have (set by a `set`/`toggle` action or an object); a key nobody set counts as null'),
  held: z.array(z.string().min(1).max(200)).max(16).optional().describe('keys that must all be held open at once, each by some visitor (a pressure plate, a wardrobe door)'),
  not: z.boolean().optional().describe('true: met while the rest is NOT met, e.g. a hint shown until a puzzle is solved'),
}).describe('a condition on the shared state: { shared: { key: value }, held: [key], not }');

/** A lock: the condition that opens it, and what a visitor is told while it is shut. */
export const lockSchema = conditionSchema.extend({
  message: z.string().min(1).max(200).optional().describe('what a visitor who tries to go there is told while it is locked; default ui.locked'),
}).describe('locked until the condition holds: { shared: { key: value }, held: [key], not, message }');

/** Deep equality of two JSON values; undefined counts as null. */
export function sameValue(a, b) {
  a ??= null; b ??= null;
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => sameValue(a[k], b[k]));
}

/**
 * Whether `cond` holds, reading the state through `read = { shared: key => value, held: key => boolean }`.
 * No condition (null or undefined) always holds.
 */
export function conditionMet(cond, read) {
  if (!cond) return true;
  const ok = Object.entries(cond.shared ?? {}).every(([k, v]) => sameValue(read.shared(k), v))
    && (cond.held ?? []).every(k => !!read.held(k));
  return cond.not ? !ok : ok;
}

/** The shared and held keys a condition reads: `{ shared: string[], held: string[] }`. */
export function conditionKeys(cond) {
  return { shared: Object.keys(cond?.shared ?? {}), held: [...(cond?.held ?? [])] };
}

/** A condition in words, for the read-back and messages: `lock:open is true and plate:west is held`. */
export function describeCondition(cond) {
  if (!cond) return 'always';
  const parts = [
    ...Object.entries(cond.shared ?? {}).map(([k, v]) => `${k} is ${JSON.stringify(v)}`),
    ...(cond.held ?? []).map(k => `${k} is held`),
  ];
  const text = parts.join(' and ') || 'always';
  return cond.not ? `not (${text})` : text;
}
