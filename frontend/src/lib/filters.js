/**
 * Everything the Films page can filter and sort by: whatever a chart on the stats page counts, and
 * a few more. Each filter says which values a watch has, so matching, the lists of choices and
 * their counts all come from the same place.
 *
 *   filter: {year: ['2026'], leads: ['Vijay', 'Trisha'], theatre: true, together: {leads: true}, from: '2026-03-10', to: '2026-06-30'}
 * Several picks mean any of them, or all at once for those in `together`. A single value does for
 * a list of one; a missing or empty one (or year 'all') doesn't filter.
 */
import { firstWatches, isFirstDay, isNewIn, isTheatre, peopleOn } from './diary.js';
import { MONTHS_LONG, WEEKDAYS_LONG, chartWeek, dayLabel, languageLabel, parseDay, starsLabel, weekLabel } from './format.js';
import { countryLabel } from './region.js';

const names = (job) => (e, film) => peopleOn(film, job).map(p => p.name);
const same = (value) => String(value);

// `order`: 'up' or 'down' by value; otherwise the most common first.
// `several`: a film can have more than one.
// `group`: where it sits under More filters; the ones without are always in sight.
// `hidden`: not there to pick by hand, only set by a chart on the stats page.
export const FILTERS = [
  { key: 'year', label: 'Year', of: e => [e.date.slice(0, 4)], text: same, order: 'down' },
  { key: 'month', group: 'when', label: 'Month', of: e => [Number(e.date.slice(5, 7))], text: m => MONTHS_LONG[m - 1], order: 'up' },
  { key: 'week', group: 'when', hidden: true, label: 'Week', of: e => [chartWeek(parseDay(e.date))], text: (w, filter) => weekLabel(picksOf(filter, 'year').length === 1 ? Number(picksOf(filter, 'year')[0]) : 'all', w), order: 'up' },
  { key: 'weekday', group: 'when', label: 'Weekday', of: e => [(parseDay(e.date).getDay() + 6) % 7], text: d => WEEKDAYS_LONG[d], order: 'up' },
  { key: 'date', group: 'when', hidden: true, label: 'Date', of: e => [e.date], text: d => dayLabel(d), order: 'down' },
  { key: 'perDay', group: 'when', hidden: true, label: 'Films in a day', of: (e, film, { onDay }) => [onDay[e.date]], text: n => `${n}-film days`, order: 'up' },
  { key: 'rating', label: 'Rating', of: e => [e.rating || 0], text: r => (r ? starsLabel(r) : 'Not rated'), order: 'down' },
  { key: 'genre', several: true, label: 'Genre', of: (e, film) => film?.genres || [], text: same },
  { key: 'language', label: 'Language', of: (e, film) => [(film?.language || 'unknown').toLowerCase()], text: l => languageLabel(l) },
  { key: 'country', several: true, group: 'film', label: 'Country', of: (e, film) => film?.countries || [], text: c => countryLabel(c) },
  { key: 'decade', group: 'film', label: 'Decade', of: (e, film) => { const y = film?.release_year || Number(e.year); return y ? [Math.floor(y / 10) * 10] : []; }, text: d => `${d}s`, order: 'down' },
  { key: 'leads', several: true, group: 'film', label: 'Lead actor', of: names('leads'), text: same, chip: n => `Starring ${n}` },
  { key: 'support', several: true, group: 'film', label: 'Supporting', of: names('support'), text: same, chip: n => `${n}, supporting` },
  { key: 'directors', several: true, group: 'film', label: 'Director', of: names('directors'), text: same, chip: n => `Directed by ${n}` },
  { key: 'composers', several: true, group: 'film', label: 'Composer', of: names('composers'), text: same, chip: n => `Music by ${n}` },
];

// `beside`: the filter it sits next to.
export const TOGGLES = [
  { key: 'newRelease', beside: 'year', label: 'New releases', hint: 'Films you watched the year they came out, in theatres or online', is: (e, film, { country, first }) => isNewIn(Number(e.date.slice(0, 4)), film, first[e.filmKey] || e, country),
    text: filter => (picksOf(filter, 'year').length === 1 ? `${picksOf(filter, 'year')[0]} releases` : 'New releases') },
  { key: 'theatre', label: 'Theatre', is: e => isTheatre(e) },
  { key: 'firstDay', group: 'watch', label: 'Release day', is: (e, film, { country }) => isFirstDay(e, film, country) },
  { key: 'liked', group: 'watch', label: 'Liked', is: e => !!e.liked },
  { key: 'rewatch', group: 'watch', label: 'Rewatches', is: e => !!e.rewatch },
  { key: 'review', group: 'watch', label: 'Reviewed', is: e => !!e.review?.trim() },
];

/** Every rating there is, best first; 0 is "not rated". */
export const RATINGS = Array.from({ length: 10 }, (_, i) => 5 - i / 2);

/** What's picked in a filter, as a list. */
export function picksOf(filter, key) {
  const value = filter[key];
  if (value == null || (key === 'year' && value === 'all')) return [];
  return key === 'year' ? [value].flat().map(String) : [value].flat();
}
export const activeFilters = (filter) => FILTERS.filter(f => picksOf(filter, f.key).length);
export const activeToggles = (filter) => TOGGLES.filter(t => filter[t.key]);

/** 4 when the picked ratings are 4 and everything above it, else null. */
export function ratedUpFrom(picks) {
  const from = Math.min(...picks);
  return picks.length && from > 0 && picks.length === RATINGS.filter(r => r >= from).length ? from : null;
}

/** A filter's picks in a few words: "Tamil", "Tamil +2", "★★★★ & up". */
export function textOf(f, filter) {
  const picks = picksOf(filter, f.key);
  if (!picks.length) return null;
  const from = f.key === 'rating' ? ratedUpFrom(picks) : null;
  if (from && from < 5) return `${starsLabel(from)} & up`;
  return f.text(picks[0], filter) + (picks.length > 1 ? ` +${picks.length - 1}` : '');
}

/** Whether a film seen twice is listed once, as it is unless the visitor asks for each watch. */
export const listsFilms = (filter) => filter.view !== 'watches';

/** What the filters need besides the watch itself. */
export function contextOf(entries, country) {
  const onDay = {};
  for (const e of entries) onDay[e.date] = (onDay[e.date] || 0) + 1;
  return { onDay, country, first: firstWatches(entries) };
}

/** The days watched between, in words: "10 Mar 2026 to 30 Jun 2026", "From 10 Mar 2026", or null. */
export function datesText({ from, to }) {
  if (from && to) return from === to ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`;
  return from ? `From ${dayLabel(from)}` : to ? `Until ${dayLabel(to)}` : null;
}

/** The filter with these first and last days (either can be null). One outside the years picked lets go of them. */
export function withDates(filter, from, to) {
  const years = picksOf(filter, 'year');
  const outside = years.length > 0 && [from, to].some(day => day && !years.includes(day.slice(0, 4)));
  return { ...filter, from, to, ...(outside && { year: 'all' }) };
}

const matches = (f, picks, together, has) => (f.several && together?.[f.key] ? picks.every(p => has.includes(p)) : picks.some(p => has.includes(p)));

/** The watches a filter (and what's typed in the search) leaves. `except` ignores one filter. */
export function applyFilter(entries, films, filter, context, search = '', except = null) {
  const wanted = activeFilters(filter).filter(f => f.key !== except).map(f => [f, picksOf(filter, f.key)]);
  const toggles = activeToggles(filter);
  const needle = search.trim().toLowerCase();
  return entries.filter(e => {
    const film = films[e.filmKey];
    return (!filter.from || e.date >= filter.from) && (!filter.to || e.date <= filter.to)
      && wanted.every(([f, picks]) => matches(f, picks, filter.together, f.of(e, film, context)))
      && toggles.every(t => t.is(e, film, context))
      && (!needle || e.title.toLowerCase().includes(needle)
        || ['cast', 'directors', 'composers'].some(job => peopleOn(film, job).some(p => p.name.toLowerCase().includes(needle))));
  });
}

/** One filter's choices given the others, with how many films each has: [{value, text, count}].
 *  With picks that go together, that's how many have those as well. */
export function choicesFor(key, entries, films, filter, context, search = '') {
  const f = FILTERS.find(x => x.key === key);
  const found = new Map((key === 'rating' ? [...RATINGS, 0] : picksOf(filter, key)).map(value => [value, new Set()]));     // always there, to be unticked
  for (const e of applyFilter(entries, films, filter, context, search, f.several && filter.together?.[key] ? null : key)) {
    for (const value of f.of(e, films[e.filmKey], context)) {
      if (!found.has(value)) found.set(value, new Set());
      found.get(value).add(e.filmKey);
    }
  }
  const list = [...found].map(([value, set]) => ({ value, text: f.text(value, filter), count: set.size }));
  const up = (a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
  return list.sort(f.order === 'up' ? up : f.order === 'down' ? (a, b) => up(b, a) : (a, b) => b.count - a.count || a.text.localeCompare(b.text));
}

const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const by = (value, flip = 1) => (a, b, films) => {
  const x = value(a, films[a.filmKey]), y = value(b, films[b.filmKey]);
  if (!x || !y) return !x && !y ? newest(a, b) : x ? -1 : 1;             // unknown ones last, either way
  return x === y ? newest(a, b) : (x < y ? 1 : -1) * flip;
};
const releasedOn = (e, film) => film?.release_date || (e.year ? `${e.year}-01-01` : null);

/** `months`: in the order they were watched, so the list can be split into months. */
export const SORTS = [
  { value: 'new', text: 'Newest first', months: true, cmp: newest },
  { value: 'old', text: 'Oldest first', months: true, cmp: (a, b) => newest(b, a) },
  { value: 'rating', text: 'Highest rated', cmp: by(e => e.rating) },
  { value: 'lowest', text: 'Lowest rated', cmp: by(e => e.rating, -1) },
  { value: 'title', text: 'Title, A to Z', cmp: (a, b) => a.title.localeCompare(b.title) || newest(a, b) },
  { value: 'runtime', text: 'Longest', cmp: by((e, film) => film?.runtime) },
  { value: 'shortest', text: 'Shortest', cmp: by((e, film) => film?.runtime, -1) },
  { value: 'released', text: 'Latest release', cmp: by(releasedOn) },
  { value: 'oldest', text: 'Earliest release', cmp: by(releasedOn, -1) },
];
