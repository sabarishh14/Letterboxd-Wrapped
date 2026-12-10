/**
 * The backend (a Hugging Face Space, backend/): the two things a browser can't
 * do. Only a username, or film titles and years, are ever sent, and the country
 * the time zone says (Leo, 2023, is a different film in India). And a film
 * picked by hand for a title, shared so the next person gets it right.
 */
import { askedBy } from './diary.js';
import { homeCountry } from './region.js';

export const API_BASE = (import.meta.env?.BACKEND_URL || import.meta.env?.VITE_API_URL || 'http://localhost:7860').replace(/\/$/, '');
const BATCH = 40;
const AHEAD = 2;                           // batches on their way at once: the next is asked for while one is answered
const RETRIES = [4000, 10000, 20000];      // ms between tries of a batch the server couldn't answer

async function call(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  } catch {
    throw new Error('Can\'t reach the server. Check your connection and try again.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `The server answered ${res.status}. Try again in a moment.`), { status: res.status });
  return body;
}

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/** Wakes the Space (a free one sleeps) so the first real call is quick. Says which way it matches titles: {match}. */
export const ping = () => call('/v1/health').catch(() => null);

/** Films TMDB finds for a name, to pick the right one by hand. */
export const searchFilms = (q, year) => call(`/v1/search?q=${encodeURIComponent(q)}${year ? `&year=${encodeURIComponent(year)}` : ''}`);

/** Someone's pick for a title ({tmdb_id, media}, 'out' when it's left out, or null to take it back),
 *  shared: once a few people agree, the next person with that title gets it (backend fixes.py).
 *  Never in the way: if it doesn't go through, it's let go. */
export const shareFix = (title, year, choice) => call('/v1/fix', {
  method: 'POST', body: JSON.stringify({ title, year, choice, home: homeCountry() || undefined }),
}).catch(() => null);

/** Doomsday or Dune: how many picked each, {doomsday, dune} (lib/poll.js). */
export const pollCounts = () => call('/v1/poll').then(body => body.counts);

/** This browser's pick, sent with its own random code: the new counts. */
export const pollVote = (me, side) => call('/v1/poll', { method: 'POST', body: JSON.stringify({ me, side }) }).then(body => body.counts);

/** A member's latest diary entries from their public feed. */
export const fetchFeed = (username) => call(`/v1/rss/${encodeURIComponent(username.trim())}`);

/** One batch's answers, tried again a few times if the server couldn't give them. */
async function matchBatch(batch, fresh) {
  for (let tries = 0; ; tries++) {
    try {
      return (await call('/v1/match', { method: 'POST', body: JSON.stringify({ films: batch, fresh, home: homeCountry() || undefined }) })).films;
    } catch (e) {
      // Unreachable, a 5xx while the Space wakes up, or "too many" while it's busy: again after a
      // longer pause each time, a few times. Any other 4xx won't change.
      if ((e.status && e.status < 500 && e.status !== 429) || tries >= RETRIES.length) throw e;
      await wait(RETRIES[tries]);
    }
  }
}

/**
 * TMDB's facts for each film ([{key, title, year, tmdb_id}]), in batches, a
 * couple on their way at once. Calls onBatch({done, total, films}) after each,
 * in order, so progress shows and what's matched can be kept even if a later
 * batch fails. `fresh` has TMDB asked again about films it didn't know last time.
 */
export async function matchFilms(films, onBatch, { fresh = false } = {}) {
  const found = {};
  const batches = [];
  for (let i = 0; i < films.length; i += BATCH) batches.push(films.slice(i, i + BATCH));
  const pending = [];
  const askNext = () => {
    if (pending.length >= batches.length) return;
    const answer = matchBatch(batches[pending.length], fresh);
    answer.catch(() => {});                  // seen when its turn comes; until then, not an error
    pending.push(answer);
  };
  for (let n = 0; n < AHEAD; n++) askNext();
  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    const answers = await pending[b];
    askNext();
    const i = b * BATCH;
    const part = {};
    const asked = new Map(batch.map(f => [f.key, askedBy(f)]));
    for (const a of answers) part[a.key] = a.film ? { ...a.film, asked: asked.get(a.key) } : null;
    Object.assign(found, part);
    await onBatch?.({ done: Math.min(i + BATCH, films.length), total: films.length, films: part, last: batch.at(-1)?.title });
  }
  return found;
}
