/**
 * The diary, as kept in the browser: one entry per watch, from the export and
 * the RSS feed alike.
 *
 *   entry: {id, filmKey, title, year, date, rating, rewatch, liked, review,
 *           tags, link, tmdbId, tmdbTv, source, theatre, theatreAsked, own, log, logged}
 *
 * tmdbTv is set when the feed says the "film" is a series (Letterboxd lists some
 * miniseries): series are kept, but left out of the stats.
 *
 * A watch is a film on a day (id = filmKey@date), so importing again, or the
 * feed repeating what the export had, never logs it twice: each only fills in
 * what the entry lacks. `theatre` is the visitor's own say (true / false), or
 * null to go by the tags. `source` is 'export' once an export has the watch (its tags are known then),
 * 'rss' until then; theatreAsked is set once the visitor has been asked about one of those. `own` is
 * set on a film's watches once the visitor puts it back: from then on it's matched as TMDB has it,
 * never as other people fixed it. `log` and `logged` are the feed's: the log's own id on Letterboxd
 * and when it was logged, so a log whose date or film is changed there moves here too (what was
 * said about it here going with it), and one deleted there goes here too (see dropGone).
 */
import { parseDay } from './format.js';
import { isTheatreTag } from './letterboxdExport.js';

/** One film, however Letterboxd names it: its title and year, case aside. */
export const filmKeyOf = (title, year) => `${String(title || '').trim().toLowerCase()}|${String(year || '').trim()}`;

export const entryIdOf = (filmKey, date) => `${filmKey}@${date}`;

/** Whether a watch was in a theatre: the visitor's say first, then its tags. */
export function isTheatre(entry) {
  if (entry.theatre === true || entry.theatre === false) return entry.theatre;
  return (entry.tags || []).some(isTheatreTag);
}

/** The watches to ask about: the feed has no tags, so any of them could have been in a theatre. */
export const theatreUnknown = (entries) => entries.filter(e => e.source === 'rss' && !e.theatreAsked && typeof e.theatre !== 'boolean' && !isTheatre(e));

/** The tags of a watch that aren't the theatre ones (IMAX, a cinema's name, who with). */
export const otherTags = (entry) => (entry.tags || []).filter(t => !isTheatreTag(t));

/** Two lists of tags as one, each once whatever its case (one added here, then on Letterboxd
 *  and imported, isn't kept twice): the first spelling stays. */
export function unionTags(a = [], b = []) {
  const out = [], seen = new Set();
  for (const tag of [...a, ...b]) {
    const key = String(tag || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1);

/**
 * `incoming` watches ({title, year, date, rating, rewatch, liked, review, tags, link, tmdb_id, and
 * from the feed log, logged}) merged into `existing` entries. Returns {entries (oldest first),
 * added, updated, moved (the new ids of logs whose date or film was changed on Letterboxd)}.
 */
export function mergeWatches(existing, incoming, source) {
  const byId = new Map(existing.map(e => [e.id, { ...e }]));
  const byLog = new Map(existing.filter(e => e.log).map(e => [e.log, e.id]));
  let added = 0, updated = 0;
  const moved = [];
  for (const w of incoming) {
    if (!w || !w.title || !/^\d{4}-\d{2}-\d{2}$/.test(w.date || '')) continue;
    const filmKey = filmKeyOf(w.title, w.year);
    const id = entryIdOf(filmKey, w.date);
    let old = byId.get(id);
    // The same log on another day or film: changed on Letterboxd. It moves, with what was said
    // about it here (a theatre visit, tags); onto the watch already there, if there's one.
    const was = !old && w.log && byId.get(byLog.get(w.log));
    if (was) {
      byId.delete(was.id);
      const sameFilm = was.filmKey === filmKey;
      byId.set(id, {
        ...was, id, filmKey, title: String(w.title).trim(), year: String(w.year || '').trim(), date: w.date,
        rating: w.rating || null, rewatch: !!w.rewatch, liked: !!w.liked, review: w.review || was.review || null,
        link: w.link || was.link, tmdbId: w.tmdb_id || (sameFilm ? was.tmdbId : null), tmdbTv: w.tmdb_tv || (sameFilm ? was.tmdbTv : null),
        own: sameFilm ? was.own : undefined, tags: unionTags(was.tags, w.tags), logged: w.logged || was.logged,
      });
      byLog.set(w.log, id);
      moved.push(id);
      continue;
    }
    if (!old) {
      byId.set(id, {
        id, filmKey, title: String(w.title).trim(), year: String(w.year || '').trim(), date: w.date,
        rating: w.rating || null, rewatch: !!w.rewatch, liked: !!w.liked, review: w.review || null,
        tags: unionTags(w.tags), link: w.link || null, tmdbId: w.tmdb_id || null, tmdbTv: w.tmdb_tv || null,
        source, theatre: null, ...(w.log ? { log: w.log, logged: w.logged || null } : {}),
      });
      if (w.log) byLog.set(w.log, id);
      added++;
      continue;
    }
    // Moved onto a day that already has a watch of the film: the two are one now.
    const other = w.log && byLog.get(w.log);
    if (other && other !== id && byId.has(other)) {
      const o = byId.get(other);
      byId.delete(other);
      Object.assign(old, { tags: unionTags(old.tags, o.tags), theatre: old.theatre ?? o.theatre, theatreAsked: old.theatreAsked || o.theatreAsked });
      byLog.set(w.log, id);
      moved.push(id);
    }
    // The feed's id for a watch the export brought, or one from before it was kept: quietly, not news.
    if (w.log && !old.log) {
      old.log = w.log; old.logged = w.logged || null;
      byLog.set(w.log, id);
    }
    if (source === 'export') old.source = source;
    let changed = false;
    for (const [field, value] of [['rating', w.rating], ['review', w.review], ['link', w.link], ['tmdbId', w.tmdb_id], ['tmdbTv', w.tmdb_tv]]) {
      if (value && !old[field]) { old[field] = value; changed = true; }
    }
    if (w.liked && !old.liked) { old.liked = true; changed = true; }
    if (w.rewatch && !old.rewatch) { old.rewatch = true; changed = true; }
    const tags = unionTags(old.tags, w.tags);
    if (tags.length !== (old.tags || []).length) { old.tags = tags; changed = true; }
    if (changed) { byId.set(id, old); updated++; }
  }
  return { entries: [...byId.values()].sort(byDate), added, updated, moved };
}

/**
 * The watches deleted on Letterboxd, gone from `entries` too: {entries, removed (their ids)}.
 * The feed is the latest logs, so a watch from it (it has a `log`) logged after the oldest of them
 * that isn't there now was deleted. Anything older is out of the feed's sight and stays; and a
 * feed that doesn't say when its logs were made (an older server), or has none, removes nothing.
 */
export function dropGone(entries, feed) {
  const items = (feed || []).filter(w => w && w.title);
  if (!items.length || items.some(w => !w.logged)) return { entries, removed: [] };
  const since = items.reduce((oldest, w) => (w.logged < oldest ? w.logged : oldest), items[0].logged);
  const logs = new Set(items.map(w => w.log).filter(Boolean));
  const ids = new Set(items.map(w => entryIdOf(filmKeyOf(w.title, w.year), w.date)));
  const removed = entries.filter(e => e.log && e.logged && e.logged > since && !logs.has(e.log) && !ids.has(e.id)).map(e => e.id);
  if (!removed.length) return { entries, removed };
  const gone = new Set(removed);
  return { entries: entries.filter(e => !gone.has(e.id)), removed };
}

/** Each film the diary names, to look up: [{key, title, year, tmdb_id?, media?, own?}]. The feed
 *  gives the TMDB id, the export doesn't, so one watch from the feed settles it for all of them. */
function filmsNamed(entries) {
  const named = new Map();
  for (const e of entries) {
    const film = named.get(e.filmKey) || { key: e.filmKey, title: e.title, year: e.year };
    if (e.tmdbTv) Object.assign(film, { tmdb_id: e.tmdbTv, media: 'tv' });
    else if (e.tmdbId && !film.media) film.tmdb_id = e.tmdbId;
    if (e.own) film.own = true;
    named.set(e.filmKey, film);
  }
  return [...named.values()];
}

/** Whether a film's matched by its title alone (the feed never gave its TMDB id): then a fix made by
 *  hand is worth sharing, as the next person with that title gets the same match. */
export const byTitle = (entries, filmKey) => {
  const watches = entries.filter(e => e.filmKey === filmKey);
  return watches.length > 0 && !watches.some(e => e.tmdbId || e.tmdbTv);
};

/** What a film was looked up by, kept with it as `asked` so the same id isn't asked for twice. */
export const askedBy = (want) => (want.tmdb_id ? `${want.media || 'movie'}:${want.tmdb_id}` : undefined);

/** The films that haven't been matched yet, or were matched by title to something other than what
 *  the feed now says they are. */
export function unmatchedFilms(entries, films) {
  return filmsNamed(entries).filter(want => {
    if (!(want.key in films)) return true;
    const film = films[want.key];
    if (film?.manual || !want.tmdb_id) return false;                  // the visitor's own pick stands
    if (!film) return true;                                           // missed by title: now there's an id
    return film.asked !== askedBy(want) && (film.tmdb_id !== want.tmdb_id || (film.media || 'movie') !== (want.media || 'movie'));
  });
}

/** Films matched by their title alone (no TMDB id from the feed, not picked by hand), to look up
 *  again when matching gets better. */
export const titleMatched = (entries, films) => filmsNamed(entries)
  .filter(want => !want.tmdb_id && want.key in films && !films[want.key]?.manual);

/** Films looked up before the server kept as much about them (the cast, the music, release dates), to
 *  ask about once more: by their ids, so what they were matched to never changes. */
export const outdatedFilms = (entries, films, facts) => filmsNamed(entries)
  .filter(({ key }) => films[key]?.tmdb_id && !isSeries(films[key]) && (films[key].facts || 1) < facts)
  .map(({ key }) => ({ key, title: '', tmdb_id: films[key].tmdb_id }));

const plainTitle = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Letterboxd sometimes renames a film (F1, then F1: The Movie) or changes its year, so the export and
 *  the feed can name one film two ways. Those count as one film here, and a watch both have as one
 *  watch. Only for names that go together: two others on one TMDB film are a wrong match, to be fixed. */
export function oneFilmEach(entries, films) {
  const byId = new Map(), keys = new Map();
  for (const { filmKey, title } of entries) {
    const id = films[filmKey]?.tmdb_id, name = plainTitle(title);
    if (!id || isSeries(films[filmKey]) || keys.has(filmKey)) continue;
    const same = (byId.get(id) || []).find(f => f.name === name || f.name.startsWith(`${name} `) || name.startsWith(`${f.name} `));
    keys.set(filmKey, same ? same.filmKey : filmKey);
    if (!same) byId.set(id, [...(byId.get(id) || []), { filmKey, name }]);
  }
  const out = [], seen = new Map();
  for (const e of entries) {
    const filmKey = keys.get(e.filmKey) || e.filmKey;
    const watch = entryIdOf(filmKey, e.date);
    if (seen.has(watch)) {
      const kept = out[seen.get(watch)];
      out[seen.get(watch)] = { ...kept, rating: kept.rating || e.rating, review: kept.review || e.review, liked: kept.liked || e.liked,
        rewatch: kept.rewatch || e.rewatch, theatre: kept.theatre ?? e.theatre, tags: unionTags(kept.tags, e.tags) };
    } else {
      seen.set(watch, out.length);
      out.push(filmKey === e.filmKey ? e : { ...e, filmKey });
    }
  }
  return out;
}

const LEADS = 3;         // the cast is in billing order: the first few are who the film is about

/** Who did a job on a film ('directors', 'composers', 'cast', or its 'leads' and 'support'): [{name, photo}]. */
export const peopleOn = (film, job) => (job === 'leads' ? film?.cast?.slice(0, LEADS) : job === 'support' ? film?.cast?.slice(LEADS) : film?.[job]) || (job === 'directors' && film?.director ? [{ name: film.director }] : []);

/** How many days after a film came out a watch was, or null if that's not known. It came out when it
 *  did where the visitor is, or else in its own country, or else on its main date. */
export function daysLate(entry, film, country) {
  const out = film?.releases?.[country] || film?.releases?.[film.countries?.[0]] || film?.release_date;
  return /^\d{4}-\d{2}-\d{2}$/.test(out || '') ? Math.round((parseDay(entry.date) - parseDay(out)) / 86400000) : null;
}

/** Seen the day it came out, the day before (a preview), the day of a premiere before that, or the
 *  opening day of its main release (or the day before) when paid previews came first: where the
 *  visitor is, or in the film's own country. */
export function isFirstDay(entry, film, country) {
  const late = daysLate(entry, film, country);
  if (late === 0 || late === -1) return true;
  const main = film?.theatrical?.[country] || film?.theatrical?.[film?.countries?.[0]] || [];
  if (main.some(day => [0, -1].includes(Math.round((parseDay(entry.date) - parseDay(day)) / 86400000)))) return true;
  return !(late > 0) && [country, film?.countries?.[0]].some(place => film?.premieres?.[place]?.includes(entry.date));
}

const THEATRE_RUN = 56;  // days a film is in theatres, give or take

/** Whether a film was probably in theatres when it was watched: out (or about to be), and not online yet. */
export function wasShowing(entry, film, country) {
  const late = daysLate(entry, film, country), online = film?.online?.[country] || film?.online?.[film.countries?.[0]];
  return late !== null && late >= -1 && late <= THEATRE_RUN && !(online <= entry.date);
}

/** {film: its first watch in the diary}. */
export function firstWatches(entries) {
  const first = {};
  for (const e of entries) if (!first[e.filmKey] || e.date < first[e.filmKey].date) first[e.filmKey] = e;
  return first;
}

/** Whether a film is one of that year's: not seen before it, and out that year (or still to come out),
 *  or out the year before but online that year (where the visitor is, or else in its own country, or
 *  else anywhere). `first` is its first watch in the whole diary. */
export function isNewIn(year, film, first, country) {
  if (Number(first.date.slice(0, 4)) < year) return false;
  const out = film?.release_year || Number(first.year);
  if (out >= year) return true;
  if (out !== year - 1 || first.rewatch || !film?.online) return false;
  const { online } = film;
  return (online[country] || online[film.countries?.[0]] || Object.values(online).sort()[0] || '').startsWith(`${year}-`);
}

/** A year's films come in three kinds: 'new', 'old' (an older film, seen for the first time) and
 *  'again' (one already seen before that year, or logged as a rewatch from the start). */
export const kindIn = (year, film, first, country) => (isNewIn(year, film, first, country) ? 'new'
  : first.rewatch || Number(first.date.slice(0, 4)) < year ? 'again' : 'old');

/** Series aren't films: kept, but left out of everything counted. */
export const isSeries = (film) => film?.media === 'tv';
