/**
 * The diary, as kept in the browser: one entry per watch, from the export and
 * the RSS feed alike.
 *
 *   entry: {id, filmKey, title, year, date, rating, rewatch, liked, review,
 *           tags, link, tmdbId, tmdbTv, source, theatre}
 *
 * tmdbTv is set when the feed says the "film" is a series (Letterboxd lists some
 * miniseries): series are kept, but left out of the stats.
 *
 * A watch is a film on a day (id = filmKey@date), so importing again, or the
 * feed repeating what the export had, never logs it twice: each only fills in
 * what the entry lacks. `theatre` is the visitor's own say (true / false), or
 * null to go by the tags.
 */
import { isTheatreTag } from './letterboxdExport.js';

/** One film, however Letterboxd names it: its title and year, case aside. */
export const filmKeyOf = (title, year) => `${String(title || '').trim().toLowerCase()}|${String(year || '').trim()}`;

export const entryIdOf = (filmKey, date) => `${filmKey}@${date}`;

/** Whether a watch was in a theatre: the visitor's say first, then its tags. */
export function isTheatre(entry) {
  if (entry.theatre === true || entry.theatre === false) return entry.theatre;
  return (entry.tags || []).some(isTheatreTag);
}

/** The tags of a watch that aren't the theatre ones (IMAX, a cinema's name, who with). */
export const otherTags = (entry) => (entry.tags || []).filter(t => !isTheatreTag(t));

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);

/**
 * `incoming` watches ({title, year, date, rating, rewatch, liked, review, tags, link, tmdb_id})
 * merged into `existing` entries. Returns {entries (oldest first), added, updated}.
 */
export function mergeWatches(existing, incoming, source) {
  const byId = new Map(existing.map(e => [e.id, { ...e }]));
  let added = 0, updated = 0;
  for (const w of incoming) {
    if (!w || !w.title || !/^\d{4}-\d{2}-\d{2}$/.test(w.date || '')) continue;
    const filmKey = filmKeyOf(w.title, w.year);
    const id = entryIdOf(filmKey, w.date);
    const old = byId.get(id);
    if (!old) {
      byId.set(id, {
        id, filmKey, title: String(w.title).trim(), year: String(w.year || '').trim(), date: w.date,
        rating: w.rating || null, rewatch: !!w.rewatch, liked: !!w.liked, review: w.review || null,
        tags: [...new Set(w.tags || [])], link: w.link || null, tmdbId: w.tmdb_id || null, tmdbTv: w.tmdb_tv || null,
        source, theatre: null,
      });
      added++;
      continue;
    }
    let changed = false;
    for (const [field, value] of [['rating', w.rating], ['review', w.review], ['link', w.link], ['tmdbId', w.tmdb_id], ['tmdbTv', w.tmdb_tv]]) {
      if (value && !old[field]) { old[field] = value; changed = true; }
    }
    if (w.liked && !old.liked) { old.liked = true; changed = true; }
    if (w.rewatch && !old.rewatch) { old.rewatch = true; changed = true; }
    const tags = [...new Set([...(old.tags || []), ...(w.tags || [])])];
    if (tags.length !== (old.tags || []).length) { old.tags = tags; changed = true; }
    if (changed) { byId.set(id, old); updated++; }
  }
  return { entries: [...byId.values()].sort(byDate), added, updated };
}

const ask = (e) => (e.tmdbTv
  ? { key: e.filmKey, title: e.title, year: e.year, tmdb_id: e.tmdbTv, media: 'tv' }
  : { key: e.filmKey, title: e.title, year: e.year, tmdb_id: e.tmdbId || undefined });

/** The films the diary names that haven't been matched yet: [{key, title, year, tmdb_id, media?}]. */
export function unmatchedFilms(entries, films) {
  const wanted = new Map();
  for (const e of entries) {
    if (wanted.has(e.filmKey)) continue;
    if (!(e.filmKey in films)) { wanted.set(e.filmKey, ask(e)); continue; }
    const film = films[e.filmKey];
    if (film?.manual) continue;                                      // the visitor's own pick stands
    // The feed says it's a series, but it was matched to a film by title: look it up as one.
    if (e.tmdbTv && film?.media !== 'tv') wanted.set(e.filmKey, ask(e));
    // A film missed by title may now have a TMDB id from the feed: try again with it.
    else if (film === null && e.tmdbId) wanted.set(e.filmKey, ask(e));
  }
  return [...wanted.values()];
}

/** Films matched by their title alone (no TMDB id from the feed, not picked by hand), to look up
 *  again when matching gets better: [{key, title, year}]. */
export function titleMatched(entries, films) {
  const withId = new Set(entries.filter(e => e.tmdbId || e.tmdbTv).map(e => e.filmKey));
  const found = new Map();
  for (const e of entries) {
    if (withId.has(e.filmKey) || found.has(e.filmKey) || !(e.filmKey in films) || films[e.filmKey]?.manual) continue;
    found.set(e.filmKey, { key: e.filmKey, title: e.title, year: e.year });
  }
  return [...found.values()];
}

/** Series aren't films: kept, but left out of everything counted. */
export const isSeries = (film) => film?.media === 'tv';
