// The story's book: which films are in it, which ones it stops at, and when each leaf turns.
// Works for any run of films (a year, all time, one month). All times are in ms from the tap that opens it.

export const OPENING = 1500;        // the cover turning over
const TITLE = 500;                  // the title page, before the first leaf
const STOP = 1450;                  // a film lifting off its page, and going back
const ENDING = 1600;                // the last page

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

/** The films worth stopping at: the best rated, spread over the whole book. */
function favourites(reel) {
  const most = Math.min(4, Math.ceil(reel.length / 6));
  const from = [5, 4.5, 4].find(r => reel.filter(m => m.rating >= r).length >= Math.min(3, most)) || 4;
  // Not while it's still getting going, or about to end, unless those are the only ones.
  const great = reel.filter(m => m.rating >= from), middle = great.filter(m => m.nth > 8 && m.nth < reel.length - 3);
  const good = middle.length >= most ? middle : great;
  if (good.length <= most) return good;
  // One from each stretch: the highest rated there, then one with a heart.
  return Array.from({ length: most }, (_, i) => good
    .slice(Math.round((i * good.length) / most), Math.round(((i + 1) * good.length) / most))
    .reduce((a, b) => (b.rating - a.rating || Number(b.liked) - Number(a.liked)) > 0 ? b : a));
}

/** At most this many, evenly spread; the first, the last and the ones to stop at are always in. */
function sample(reel, keep, most) {
  if (reel.length <= most) return reel;
  const chosen = new Set([reel[0], reel[reel.length - 1], ...keep]);
  const rest = reel.filter(m => !chosen.has(m)), room = most - chosen.size;
  for (let i = 0; i < room; i++) chosen.add(rest[Math.floor((i * rest.length) / room)]);
  return reel.filter(m => chosen.has(m));
}

/**
 * Page 0 is the title, then one film a page, and the end is always a right-hand page (so a leaf's
 * front is page 2k and its back page 2k + 1).
 *
 *   films    [{...film, nth}]        nth: its place among all the films
 *   leaves   [{start, ms}]
 *   stops    [{film, page, start, ms}]
 *   slow     the pages seen long enough to want a sharp poster
 *   length   the whole thing
 */
export function flipPlan(reel, most = 200) {
  const all = reel.map((m, i) => ({ ...m, nth: i + 1 }));
  const loved = favourites(all);
  const films = sample(all, loved, most);
  const count = Math.ceil((films.length + 1) / 2);
  // A left-hand page shows once its own leaf has turned, a right-hand one once the leaf before has.
  const after = new Map();
  for (const film of loved) {
    const page = films.indexOf(film) + 1, leaf = page % 2 ? (page - 1) / 2 : page / 2 - 1;
    if (!after.has(leaf)) after.set(leaf, { film, page });
  }
  const halts = [...after.keys()].sort((a, b) => a - b);

  const pace = clamp(4100 / count, 40, 380);
  const leaves = [], stops = [], slow = new Set([1, 2, films.length - 1, films.length]);
  let t = OPENING + TITLE, landed = 0;
  for (let k = 0; k < count; k++) {
    const ahead = (halts.find(h => h >= k) ?? count - 1) - k;
    const behind = k - ((halts.filter(h => h < k).pop() ?? -1) + 1);
    const ease = Math.max(Math.exp(-ahead / 1.7), Math.exp(-behind / 1.3));        // 1 next to a stop, 0 in full flow
    // A leaf never overtakes the one before it.
    const ms = Math.max(540 + ease * 240, landed + 30 - t);
    leaves.push({ start: t, ms });
    landed = t + ms;
    if (pace > 130 || ahead < 2 || behind < 1) for (const p of [2 * k, 2 * k + 1, 2 * k + 2]) slow.add(p);
    const stop = after.get(k);
    if (stop) {
      stops.push({ ...stop, start: t + ms * 0.86, ms: STOP });
      t += ms * 0.86 + STOP - 260;
    } else t += pace + ease * 115;
  }
  return { films, leaves, stops, slow, length: landed + ENDING };
}
