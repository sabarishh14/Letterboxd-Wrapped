/**
 * Every stat for a year (or 'all'), worked out in the browser from the diary
 * and the films TMDB matched. The same numbers, and the same shape, as
 * DailyTrack's /api/movies/stats, plus what the story needs (genres, first and
 * last film, five-stars) and more of its own: the people behind the films,
 * release days, last year alongside, milestones, every day, places and decades.
 */
import { chartWeek, isoDay, languageLabel, parseDay } from './format.js';
import { daysLate, firstWatches, isFirstDay, isTheatre, kindIn, otherTags, peopleOn } from './diary.js';

const yearOf = (iso) => Number(iso.slice(0, 4));

/** (weeks, months) a period covers, for per-week / per-month averages. */
function periodUnits(year, availableYears, today) {
  if (year === 'all') {
    if (!availableYears.length) return [52, 12];
    const months = Math.max(1, (today.getFullYear() - Math.min(...availableYears)) * 12 + today.getMonth() + 1);
    return [Math.max(1, months * 4.33), months];
  }
  const yr = Number(year);
  if (yr === today.getFullYear()) {
    const days = Math.max(1, Math.round((today - new Date(yr, 0, 1)) / 86400000));
    return [Math.max(1, days / 7), Math.max(1, days / 30.44)];
  }
  return [52, 12];
}

/** {code: count} → chart bars: the biggest 9 and everything else as "Other". */
function topLanguages(counts, limit = 10) {
  const entry = (code, count) => ({ code, language: languageLabel(code), count });
  const items = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (items.length <= limit) return items.map(([c, n]) => entry(c, n));
  const rest = items.slice(limit - 1).reduce((s, [, n]) => s + n, 0);
  return [...items.slice(0, limit - 1).map(([c, n]) => entry(c, n)), { code: null, language: 'Other', count: rest }];
}

/** A comparable release date: the full date, else 1 Jan of the year, else null. */
function releasedOn(film) {
  if (!film) return null;
  const parts = String(film.release_date || '').split('-').map(Number);
  if (parts[0]) return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  return film.release_year ? new Date(Number(film.release_year), 0, 1) : null;
}

const fmtStreakDay = (d) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

function longestStreak(isoDates) {
  const days = [...new Set(isoDates)].sort().map(parseDay);
  if (!days.length) return { length: 0, start: null, end: null };
  let best = [1, days[0], days[0]], run = 1, start = days[0];
  for (let i = 1; i < days.length; i++) {
    if (Math.round((days[i] - days[i - 1]) / 86400000) === 1) run++;
    else { run = 1; start = days[i]; }
    if (run > best[0]) best = [run, start, days[i]];
  }
  return { length: best[0], start: fmtStreakDay(best[1]), end: fmtStreakDay(best[2]) };
}

const topCounts = (counts, n) => Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n)
  .map(([name, count]) => ({ name, count }));

/** The best five, and the films that missed out with the same rating as the fifth. */
const topFive = (ranked) => ({
  films: ranked.slice(0, 5),
  also: ranked.slice(5).filter(m => m.rating === ranked[4].rating),
});

/** The same few numbers for any set of watches, to put two years side by side. */
function totals(logs, films) {
  const given = logs.filter(e => e.rating > 0).map(e => e.rating);
  return {
    films: new Set(logs.map(e => e.filmKey)).size,
    hours: Math.round(logs.reduce((s, e) => s + (films[e.filmKey]?.runtime || 0), 0) / 60),
    visits: logs.filter(isTheatre).length,
    rating: given.length ? Math.round((given.reduce((a, b) => a + b, 0) / given.length) * 10) / 10 : null,
  };
}

const LIFE_MARKS = [1, 50, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
const YEAR_MARKS = [1, 25, 50, 100, 150, 200, 250, 300, 365, 400, 500, 600, 700, 800, 900, 1000];

export function computeStats(entries, films, year = 'all', today = new Date(), country = null) {
  const filmOf = (e) => films[e.filmKey] || null;
  const available_years = [...new Set(entries.map(e => yearOf(e.date)))].sort((a, b) => b - a);
  const logs = year === 'all' ? entries : entries.filter(e => yearOf(e.date) === Number(year));
  const card = (e) => {
    const f = filmOf(e);
    return { film_key: e.filmKey, entry_id: e.id, tmdb_id: f?.tmdb_id || null, name: e.title,
             poster_path: f?.poster_path || null, release_year: f?.release_year || Number(e.year) || null };
  };

  const total_entries = logs.length;
  const total_reviews = logs.filter(e => e.review && e.review.trim()).length;
  const total_likes = logs.filter(e => e.liked).length;
  const total_minutes = logs.reduce((s, e) => s + (filmOf(e)?.runtime || 0), 0);
  const total_hours = Math.round((total_minutes / 60) * 10) / 10;
  const uniqueKeys = [...new Set(logs.map(e => e.filmKey))];
  const films_logged = uniqueKeys.length;
  const [weeks, months] = periodUnits(year, available_years, today);
  const avg_per_month = Math.round((films_logged / months) * 10) / 10;
  const avg_per_week = Math.round((films_logged / weeks) * 10) / 10;

  // Highest rated: each film's best rating of all time, for the films watched in the period.
  const bestEver = {};
  for (const e of entries) if (e.rating > 0) bestEver[e.filmKey] = Math.max(bestEver[e.filmKey] || 0, e.rating);
  const loved = new Set(entries.filter(e => e.liked).map(e => e.filmKey));
  const rated = [];
  const seenRated = new Set();
  for (const e of logs) {
    if (bestEver[e.filmKey] && !seenRated.has(e.filmKey)) {
      seenRated.add(e.filmKey);
      rated.push({ ...card(e), movie_id: e.filmKey, rating: bestEver[e.filmKey] });
    }
  }
  // Between films with the same rating, the ones you gave a heart come first.
  const allRated = rated.sort((a, b) => b.rating - a.rating || loved.has(b.film_key) - loved.has(a.film_key));
  const highest_rated = allRated.slice(0, 20);
  // A year's films by kind: its own, older ones seen for the first time, and ones seen before.
  const firstEver = firstWatches(entries), kinds = {};
  if (year !== 'all') for (const key of uniqueKeys) kinds[key] = kindIn(Number(year), films[key], firstEver[key], country);
  const ofKind = (kind) => allRated.filter(m => kinds[m.film_key] === kind);
  const howMany = (kind) => uniqueKeys.filter(key => kinds[key] === kind).length;
  const highest_rated_by = { new: ofKind('new').slice(0, 20), old: ofKind('old').slice(0, 20), again: ofKind('again').slice(0, 20) };

  const by_week = Array(52).fill(0), by_day = Array(7).fill(0), by_month = Array(12).fill(0);
  for (const e of logs) {
    const d = parseDay(e.date);
    by_week[chartWeek(d) - 1]++;
    by_day[(d.getDay() + 6) % 7]++;
    by_month[d.getMonth()]++;
  }
  // Films, each once, by the month: a month of one film watched three times had one.
  const month_films = by_month.map((_, i) => new Set(logs.filter(e => Number(e.date.slice(5, 7)) === i + 1).map(e => e.filmKey)).size);

  const perYear = {};
  for (const e of logs) (perYear[yearOf(e.date)] ||= new Set()).add(e.filmKey);
  const films_by_year = Object.keys(perYear).map(Number).sort((a, b) => a - b).map(y => ({ year: y, count: perYear[y].size }));

  const languages = {};
  for (const key of uniqueKeys) {
    const code = (films[key]?.language || '').toLowerCase() || 'unknown';
    languages[code] = (languages[code] || 0) + 1;
  }
  const films_by_language = topLanguages(languages), all_languages = topLanguages(languages, Infinity);

  const watchCount = {};
  for (const e of logs) watchCount[e.filmKey] = (watchCount[e.filmKey] || 0) + 1;
  const firstLog = {};
  for (const e of logs) firstLog[e.filmKey] ||= e;
  const most_rewatched = Object.entries(watchCount).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 50)
    .map(([key, n]) => ({ ...card(firstLog[key]), movie_id: key, watch_count: n }));

  const longest_streak = longestStreak(logs.map(e => e.date));

  const rating_distribution = {};
  for (const e of logs) if (e.rating > 0) {
    const k = Number(e.rating).toFixed(1);
    rating_distribution[k] = (rating_distribution[k] || 0) + 1;
  }

  // Theatre trips: watches tagged as one on Letterboxd, or marked here.
  const theatreMovies = [];
  const supplementary_tags = {};
  for (const e of logs) {
    if (!isTheatre(e)) continue;
    const tags = otherTags(e).map(t => t.toLowerCase());
    tags.forEach(t => { supplementary_tags[t] = (supplementary_tags[t] || 0) + 1; });
    const visit = { ...card(e), movie_id: e.filmKey, log_id: e.id, tags, year: yearOf(e.date), date: e.date };
    if (e.rating) visit.rating = e.rating;
    theatreMovies.push(visit);
  }
  const theatre_stats = { total_visits: theatreMovies.length, supplementary_tags, movies: theatreMovies };

  // Extremes: longest and shortest runtime; oldest and newest release (never one still to come).
  const lastWatched = {};
  for (const e of logs) if (!lastWatched[e.filmKey] || e.date > lastWatched[e.filmKey]) lastWatched[e.filmKey] = e.date;
  let longest = null, shortest = null, oldest = null, newest = null, oldestKey = null, newestKey = null;
  for (const key of uniqueKeys) {
    const f = films[key];
    if (!f) continue;
    const obj = { ...card(firstLog[key]), id: key, runtime: f.runtime, release_date: f.release_date,
                  release_year: f.release_year, watched_date: lastWatched[key] };
    if (f.runtime) {
      if (!longest || f.runtime > longest.runtime) longest = obj;
      if (!shortest || f.runtime < shortest.runtime) shortest = obj;
    }
    const on = releasedOn(f);
    if (on && on <= today) {
      const tie = f.tmdb_id || 0;
      if (!oldestKey || on < oldestKey[0] || (+on === +oldestKey[0] && -tie < oldestKey[1])) { oldestKey = [on, -tie]; oldest = obj; }
      if (!newestKey || on > newestKey[0] || (+on === +newestKey[0] && tie > newestKey[1])) { newestKey = [on, tie]; newest = obj; }
    }
  }

  // For the story (Wrapped.jsx).
  const genres = {};
  for (const key of uniqueKeys) {
    const f = films[key];
    (f?.genres || []).forEach(g => { genres[g] = (genres[g] || 0) + 1; });
  }
  // People go by how often you watched them, so a rewatch counts again. Level on that, whoever has
  // more different films comes first, then whose films you rated higher.
  const mostSeen = (job) => {
    const found = new Map();
    for (const key of uniqueKeys) for (const p of peopleOn(films[key], job)) {
      const person = found.get(p.name) || { name: p.name, photo: null, count: 0, films: 0, given: [] };
      person.count += watchCount[key];
      person.films++;
      person.photo ||= p.photo || null;
      if (bestEver[key]) person.given.push(bestEver[key]);
      found.set(p.name, person);
    }
    const average = ({ given }) => (given.length ? given.reduce((a, b) => a + b, 0) / given.length : 0);
    return [...found.values()]
      .sort((a, b) => b.count - a.count || b.films - a.films || average(b) - average(a) || (a.name < b.name ? -1 : 1))
      .slice(0, 10).map(({ name, photo, count, films: of }) => ({ name, photo, count, films: of }));
  };
  const people = { directors: mostSeen('directors'), leads: mostSeen('leads'), composers: mostSeen('composers') };

  // Seen the day it came out (or at a preview or premiere), and within three days.
  const first_day = [], seenNew = new Set();
  let first_days = 0;
  for (const e of logs) {
    const late = daysLate(e, filmOf(e), country), first = isFirstDay(e, filmOf(e), country);
    if (seenNew.has(e.filmKey) || (!first && !(late >= 1 && late <= 3))) continue;
    seenNew.add(e.filmKey);
    if (first) first_day.push({ ...card(e), movie_id: e.filmKey, rating: e.rating, date: e.date });
    else first_days++;
  }

  // This year against last year by the same day; a past year against the whole one before.
  let compare = null;
  if (year !== 'all') {
    const before = Number(year) - 1, soFar = Number(year) === today.getFullYear();
    const until = `${before}${soFar ? isoDay(today).slice(4) : '-12-31'}`;
    const then = entries.filter(e => yearOf(e.date) === before && e.date <= until);
    const whole = new Set(entries.filter(e => yearOf(e.date) === before).map(e => e.filmKey)).size;
    if (then.length && logs.length) compare = { before, soFar, until, whole, now: totals(logs, films), then: totals(then, films) };
  }

  // The 100th film and the like: of the year, or of the whole diary. A rewatch isn't another film.
  const marks = year === 'all' ? LIFE_MARKS : YEAR_MARKS;
  const milestones = marks.filter(n => n <= films_logged)
    .map(n => ({ n, ...card(firstLog[uniqueKeys[n - 1]]), movie_id: uniqueKeys[n - 1], date: firstLog[uniqueKeys[n - 1]].date }));
  const nextMark = marks.find(n => n > films_logged);
  const next_milestone = nextMark && (year === 'all' || Number(year) === today.getFullYear()) ? { n: nextMark, left: nextMark - films_logged } : null;

  const by_date = {};
  for (const e of logs) (by_date[e.date] ||= []).push(e.title);
  const theatre_days = logs.filter(isTheatre).map(e => e.date);             // a day with two trips is there twice
  const month_visits = by_month.map((_, i) => theatre_days.filter(day => Number(day.slice(5, 7)) === i + 1).length);

  // The ones you rated highest of a few films; a heart settles a tie.
  const favourites = (keys, n) => [...new Set(keys)]
    .sort((a, b) => (bestEver[b] || 0) - (bestEver[a] || 0) || loved.has(b) - loved.has(a))
    .slice(0, n).map(key => card(firstLog[key]));
  // A month's best: between equals, a new film, then an older one seen for the first time, then a rewatch
  // (also of a film first seen earlier that year), and then one with a heart.
  const freshness = (e) => (firstEver[e.filmKey] === e ? ['new', 'old', 'again'].indexOf(kindIn(yearOf(e.date), filmOf(e), e, country)) : 2);
  const bestOf = (watches) => [...watches].sort((a, b) => (bestEver[b.filmKey] || 0) - (bestEver[a.filmKey] || 0)
    || freshness(a) - freshness(b) || loved.has(b.filmKey) - loved.has(a.filmKey))[0];
  const month_best = by_month.map((n, i) => (n ? card(bestOf(logs.filter(e => Number(e.date.slice(5, 7)) === i + 1))) : null));

  const places = {}, decades = {};
  for (const key of uniqueKeys) {
    for (const c of films[key]?.countries || []) places[c] = (places[c] || 0) + 1;
    const released = card(firstLog[key]).release_year;
    if (released) (decades[Math.floor(released / 10) * 10] ||= []).push(key);
  }
  const films_by_country = topCounts(places, Infinity).map(({ name, count }) => ({ code: name, count }));
  const films_by_decade = Object.keys(decades).map(Number).sort((a, b) => b - a)
    .map(decade => ({ decade, count: decades[decade].length, top: favourites(decades[decade], 3) }));

  // For the story. Every film once, in the order first watched, for its book. And the best few, to choose
  // the favourite from: between equals, one with a heart, then watched more, then seen in a theatre.
  const reel = [], times = {}, trips = {};
  for (const e of logs) {
    if (!times[e.filmKey]) reel.push({ ...card(e), date: e.date, rating: bestEver[e.filmKey] || null, liked: loved.has(e.filmKey), kind: kinds[e.filmKey] });
    times[e.filmKey] = (times[e.filmKey] || 0) + 1;
    if (isTheatre(e)) trips[e.filmKey] = 1;
  }
  const ranked = [...allRated].sort((a, b) => b.rating - a.rating || loved.has(b.film_key) - loved.has(a.film_key)
    || times[b.film_key] - times[a.film_key] || (trips[b.film_key] || 0) - (trips[a.film_key] || 0));
  const inIt = ranked.filter(m => year === 'all' || kinds[m.film_key] === 'new');
  const contenders = inIt.slice(0, [8, 4, 2].find(n => inIt.length >= n) || 0);
  // What you went back to, with how often it's in the diary by then (and once more if that began with a rewatch).
  const everWatched = {};
  if (year !== 'all') for (const e of entries) if (yearOf(e.date) <= Number(year)) everWatched[e.filmKey] = (everWatched[e.filmKey] || 0) + 1;
  const again = reel.filter(m => m.kind === 'again')
    .map(m => ({ ...m, times: everWatched[m.film_key] + (firstEver[m.film_key].rewatch ? 1 : 0), at_least: Boolean(firstEver[m.film_key].rewatch) }))
    .sort((a, b) => b.times - a.times || times[b.film_key] - times[a.film_key] || (b.rating || 0) - (a.rating || 0)).slice(0, 5);

  const ratings = logs.filter(e => e.rating > 0).map(e => e.rating);
  const fiveStars = new Set(logs.filter(e => e.rating === 5).map(e => e.filmKey)).size;

  return {
    year: String(year), available_years, today: isoDay(today),
    total_entries, total_reviews, total_likes, total_minutes, total_hours, films_logged,
    avg_per_month, avg_per_week,
    highest_rated, highest_rated_by,
    by_week, by_month, month_films, month_best, month_visits, by_day, rating_distribution, theatre_stats,
    extremes: { longest, shortest, oldest, newest },
    films_by_year, films_by_language, all_languages, films_by_country, films_by_decade, most_rewatched, longest_streak,
    people, first_day, first_days, compare, milestones, next_milestone, by_date, theatre_days,
    wrapped: {
      top_all: topFive(allRated),
      top_released: topFive(ofKind('new')),
      top_older: topFive(ofKind('old')),
      top_directors: people.directors.slice(0, 5).map(({ name, count, films: of }) => ({ name, count, films: of })),
      top_genres: topCounts(genres, 5),
      first: logs.length ? { ...card(logs[0]), date: logs[0].date } : null,
      last: logs.length ? { ...card(logs[logs.length - 1]), date: logs[logs.length - 1].date } : null,
      average_rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100 : null,
      five_stars: fiveStars,
      rewatches: logs.filter(e => e.rewatch).length,
      matched: uniqueKeys.filter(k => films[k]).length,
      kinds: year === 'all' ? null : { new: howMany('new'), old: howMany('old'), again: howMany('again') },
      reel, contenders, again,
    },
  };
}
