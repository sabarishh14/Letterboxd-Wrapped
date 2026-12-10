/**
 * Doomsday or Dune: the poll for Dunesday, when Avengers: Doomsday and Dune: Part Three open on the
 * same day. It shows while films load and on the stats page, until the end of January.
 *
 * One vote a browser: it makes up a random code the first time and keeps it here, with its pick. The
 * server keeps only a scrambled copy of the code (backend poll.py), so a pick can be changed, never
 * counted twice. Every poll on the page shares one state, so a vote while films load shows on the stats.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { pollCounts, pollVote } from './api.js';

export const OPENS = new Date(2026, 11, 18);
const ENDS = new Date(2027, 1, 1);
export const pollOn = (now = new Date()) => now < ENDS;

export const SIDES = ['doomsday', 'dune'];
const KEY = 'tldw-dunesday';
const REFRESH = 20000;

const kept = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const keep = (side) => {
  kept.side = side;
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* private mode: it's forgotten, that's all */ }
};
const myCode = () => {
  if (!kept.me) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    kept.me = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return kept.me;
};

let state = { side: SIDES.includes(kept.side) ? kept.side : null, counts: null, failed: false };
const listeners = new Set();
const set = (change) => { state = { ...state, ...change }; listeners.forEach(l => l()); };
let asked = 0, sent = 0;

/** The latest counts, unless they were asked for a moment ago. */
export function refresh() {
  if (Date.now() - asked < REFRESH / 2) return;
  asked = Date.now();
  pollCounts().then(counts => set({ counts })).catch(() => {});
}

/** This browser's pick ('doomsday' or 'dune'). It shows at once; if it doesn't go through, it's undone. */
export async function vote(side) {
  if (!SIDES.includes(side) || side === state.side) return;
  const before = state, me = myCode();
  const counts = state.counts && { ...state.counts, [side]: state.counts[side] + 1 };
  if (counts && state.side) counts[state.side] = Math.max(0, counts[state.side] - 1);
  set({ side, counts, failed: false });
  keep(side);
  const turn = ++sent;                     // a quick change of mind: only the last answer counts
  try {
    const answer = await pollVote(me, side);
    if (turn === sent) { set({ counts: answer }); asked = Date.now(); }
  } catch {
    if (turn === sent) { set({ side: before.side, counts: before.counts, failed: true }); keep(before.side); }
  }
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

/** {side, counts, failed}: counts is {doomsday, dune}, or null until the server answers. Kept fresh while shown. */
export function usePoll() {
  const now = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    refresh();
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, REFRESH);
    return () => clearInterval(id);
  }, []);
  return now;
}
