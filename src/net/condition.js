import { useCallback, useSyncExternalStore } from 'react';
import { conditionMet } from '../lib/condition.js';
import { getShared, subscribeShared } from './shared.js';
import { isHeld, subscribeHeld } from './held.js';

/**
 * Conditions (src/lib/condition.js) read against the live state of the event: the shared values (./shared.js)
 * and what visitors hold open (./held.js). Outside an event both are this page's own, so a locked stop or a
 * hint behaves the same in a plain viewer.
 */
const READ = { shared: key => getShared(key, null), held: isHeld };

/** Whether `cond` holds now; no condition always holds. */
export const isMet = cond => conditionMet(cond, READ);

/** Calls `cb` when anything a condition could read changes. */
export function subscribeConditions(cb) {
  const a = subscribeShared(cb), b = subscribeHeld(cb);
  return () => { a(); b(); };
}

/** Whether `cond` holds; re-renders when it changes. */
export function useCondition(cond) {
  const key = JSON.stringify(cond ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const snap = useCallback(() => isMet(cond), [key]);
  return useSyncExternalStore(subscribeConditions, snap, snap);
}
