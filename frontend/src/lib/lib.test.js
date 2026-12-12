// The browser-side logic: reading the export, merging, and the stats.
//   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { parseCsv } from './csv.js';
import { readExport, isTheatreTag, usernameOf, ExportError } from './letterboxdExport.js';
import { byTitle, dropGone, filmKeyOf, isFirstDay, isNewIn, isSeries, isTheatre, mergeWatches, oneFilmEach, outdatedFilms, theatreUnknown, titleMatched, unmatchedFilms, wasShowing } from './diary.js';
import { flipPlan } from './flipbook.js';
import { drawOf, pairIn, placesOf } from './knockout.js';
import { computeStats } from './stats.js';
import { FILTERS, RATINGS, SORTS, applyFilter, choicesFor, contextOf, datesText, listsFilms, textOf, withDates } from './filters.js';
import { themeOf } from './themes.js';
import { untangle } from './settings.js';
import { cleanTag, learnTags, suggestTags, unionTags } from './tags.js';
import { countryLabel, homeCountry } from './region.js';
import { chartWeek, isoWeek, parseDay, weekLabel } from './format.js';

const DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2024-01-02,Heat,1995,https://boxd.it/a,4.5,,"theatre, imax",2024-01-01
2024-01-03,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/b,5,,,2024-01-02
2024-03-10,Heat,1995,https://boxd.it/c,4,Yes,,2024-03-09
2023-12-31,Paterson,2016,https://boxd.it/d,,,with-friends,2023-12-31
`;
const REVIEWS = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2024-01-03,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/b,5,,"Wow.
Just ""wow"", truly.",,2024-01-02
`;
const LIKES = `Date,Name,Year,Letterboxd URI
2024-03-10,Heat,1995,https://boxd.it/x
`;
const WATCHED = `Date,Name,Year,Letterboxd URI
2020-01-01,Heat,1995,https://boxd.it/x
2020-01-01,Alien,1979,https://boxd.it/y
`;

async function exportZip({ folder = 'letterboxd-someone-2024-12-01', extra = {} } = {}) {
  const zip = new JSZip();
  const put = (path, text) => zip.file(folder ? `${folder}/${path}` : path, text);
  put('diary.csv', DIARY);
  put('reviews.csv', REVIEWS);
  put('likes/films.csv', LIKES);
  put('watched.csv', WATCHED);
  put('deleted/diary.csv', DIARY.replace('Heat,1995', 'Deleted Film,1999'));
  Object.entries(extra).forEach(([p, t]) => put(p, t));
  return zip.generateAsync({ type: 'uint8array' });
}

test('csv: quoted commas, quotes and line breaks', () => {
  const rows = parseCsv(REVIEWS);
  assert.equal(rows[0].Name, 'Crouching Tiger, Hidden Dragon');
  assert.equal(rows[0].Review, 'Wow.\nJust "wow", truly.');
});

test('export: diary, reviews, likes and watched; deleted/ left out', async () => {
  const { watches, watched } = await readExport(await exportZip());
  assert.deepEqual(watches.map(w => [w.title, w.date]), [
    ['Paterson', '2023-12-31'], ['Heat', '2024-01-01'], ['Crouching Tiger, Hidden Dragon', '2024-01-02'], ['Heat', '2024-03-09'],
  ]);
  const tiger = watches[2];
  assert.equal(tiger.review, 'Wow.\nJust "wow", truly.');
  assert.equal(tiger.rating, 5);
  // A like goes on the film's latest watch.
  assert.deepEqual(watches.filter(w => w.title === 'Heat').map(w => w.liked), [false, true]);
  assert.deepEqual(watches[1].tags, ['theatre', 'imax']);
  assert.equal(watches[3].rewatch, true);
  assert.deepEqual(watched, [{ title: 'Alien', year: '1979' }]);
});

test('export: the favourites on the profile, named from watched.csv and the likes', async () => {
  const profile = `Date Joined,Username,Given Name,Favorite Films
2021-11-09,someone,Some,"https://boxd.it/y, https://boxd.it/gone, https://boxd.it/x"
`;
  const { favourites, username } = await readExport(await exportZip({ extra: { 'profile.csv': profile } }));
  assert.equal(username, 'someone');
  assert.deepEqual(favourites, [{ title: 'Alien', year: '1979' }, { title: 'Heat', year: '1995' }]);
  assert.deepEqual((await readExport(await exportZip())).favourites, []);
});

test('export: a ZIP without a folder, and diary.csv alone', async () => {
  assert.equal((await readExport(await exportZip({ folder: '' }))).watches.length, 4);
  const lone = await readExport(new TextEncoder().encode(DIARY), 'diary.csv');
  assert.equal(lone.watches.length, 4);
});

test('export: anything else is refused', async () => {
  await assert.rejects(readExport(new TextEncoder().encode('hello,world\n1,2'), 'x.csv'), ExportError);
  await assert.rejects(readExport(new Uint8Array([0x50, 0x4b, 1, 2, 3])), ExportError);
});

test('export: whose it is, from profile.csv or the ZIP\'s name', async () => {
  const profile = 'Date Joined,Username,Given Name,Email Address\n2020-01-01,some_one,Some,some@example.com\n';
  const named = await readExport(await exportZip({ extra: { 'profile.csv': profile } }), 'letterboxd-other-2026-12-07-10-00-utc.zip');
  assert.equal(named.username, 'some_one');
  assert.ok(!JSON.stringify(named).includes('example.com'));               // only the username is taken
  assert.equal((await readExport(await exportZip(), 'letterboxd-some_one-2026-12-07-10-00-utc (1).zip')).username, 'some_one');
  assert.equal((await readExport(await exportZip(), 'films.zip')).username, null);
  assert.equal((await readExport(new TextEncoder().encode(DIARY), 'diary.csv')).username, null);
});

test('usernames: typed, with an @, or as a link', () => {
  for (const t of ['some_one', ' @some_one ', 'https://letterboxd.com/some_one/', 'letterboxd.com/some_one/films/diary/', 'http://www.letterboxd.com/some_one']) {
    assert.equal(usernameOf(t), 'some_one', t);
  }
  assert.equal(usernameOf(null), '');
});

test('themes: Letterboxd unless another was picked', () => {
  assert.deepEqual(['midnight', 'matinee', 'lb', 'dt', undefined].map(themeOf), ['midnight', 'matinee', 'lb', 'lb', 'lb']);
});

test('theatre tags', () => {
  for (const t of ['theatre', 'Theater', 'in-cinema', 'big screen', 'overall-theatres', 'theatres-2024', '"theatre"', '“cinema”']) assert.ok(isTheatreTag(t), t);
  for (const t of ['imax', 'theatrical', 'pvr']) assert.ok(!isTheatreTag(t), t);
  assert.equal(isTheatre({ tags: ['imax'], theatre: true }), true);
  assert.equal(isTheatre({ tags: ['theatre'], theatre: false }), false);
  assert.equal(isTheatre({ tags: ['theatre'], theatre: null }), true);
});

test('merge: the same watch never twice; each source fills in what was missing', async () => {
  const { watches } = await readExport(await exportZip());
  let { entries, added } = mergeWatches([], watches, 'export');
  assert.equal(added, 4);
  ({ entries, added } = mergeWatches(entries, watches, 'export'));
  assert.equal(added, 0);
  const rss = [{ title: 'Paterson', year: '2016', date: '2023-12-31', rating: 4, liked: true, tmdb_id: 370755, review: 'Calm.' },
               { title: 'Perfect Days', year: '2023', date: '2024-12-05', rating: 4.5, tmdb_id: 976893 }];
  const r = mergeWatches(entries, rss, 'rss');
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  const paterson = r.entries.find(e => e.title === 'Paterson');
  assert.deepEqual([paterson.rating, paterson.liked, paterson.tmdbId, paterson.review, paterson.tags],
                   [4, true, 370755, 'Calm.', ['with-friends']]);
  assert.equal(r.entries.at(-1).title, 'Perfect Days');     // oldest first
  assert.deepEqual(unmatchedFilms(r.entries, { [filmKeyOf('Heat', '1995')]: { runtime: 170 } }).map(f => f.title).sort(),
                   ['Crouching Tiger, Hidden Dragon', 'Paterson', 'Perfect Days']);
});

test('series: the feed says so; looked up as one, and left alone once picked by hand', () => {
  const ad = filmKeyOf('Adolescence', '2025');
  const ob = filmKeyOf('Obsession', '2025');
  const { entries } = mergeWatches([], [
    { title: 'Adolescence', year: '2025', date: '2026-11-23' },                       // the export: no ids
    { title: 'Obsession', year: '2025', date: '2026-06-01' },
    { title: 'Heat', year: '1995', date: '2026-01-01', tmdb_id: 949 },
  ], 'export');
  const { entries: synced } = mergeWatches(entries, [{ title: 'Adolescence', year: '2025', date: '2026-11-23', tmdb_tv: 249042 }], 'rss');
  assert.equal(synced.find(e => e.filmKey === ad).tmdbTv, 249042);
  // Matched by title to a film, but the feed says it's a series: asked again, as a series.
  const films = { [ad]: { tmdb_id: 1478143, title: 'The Real Adolescence' }, [ob]: { tmdb_id: 1436161 }, [filmKeyOf('Heat', '1995')]: { tmdb_id: 949 } };
  assert.deepEqual(unmatchedFilms(synced, films), [{ key: ad, title: 'Adolescence', year: '2025', tmdb_id: 249042, media: 'tv' }]);
  assert.deepEqual(unmatchedFilms(synced, { ...films, [ad]: { tmdb_id: 249042, media: 'tv' } }), []);
  assert.deepEqual(unmatchedFilms(synced, { ...films, [ad]: { tmdb_id: 7, manual: true } }), []);   // a hand pick stands
  // Matched by title to the wrong film, then the feed (here, a rewatch) says which it is: asked again, once.
  const { entries: again } = mergeWatches(entries, [{ title: 'Obsession', year: '2025', date: '2026-11-01', tmdb_id: 1339713 }], 'rss');
  const right = { key: ob, title: 'Obsession', year: '2025', tmdb_id: 1339713 };
  assert.deepEqual(unmatchedFilms(again, films), [right]);
  assert.deepEqual(unmatchedFilms(again, {}).find(f => f.key === ob), right);
  assert.deepEqual(unmatchedFilms(again, { ...films, [ob]: { tmdb_id: 1339713 } }), []);
  assert.deepEqual(unmatchedFilms(again, { ...films, [ob]: { tmdb_id: 5, asked: 'movie:1339713' } }), []);   // TMDB dropped that id
  // Matched by title alone: checked again when matching improves (not Heat: the feed gave its id).
  assert.deepEqual(titleMatched(entries, films).map(f => f.title).sort(), ['Adolescence', 'Obsession']);
  assert.deepEqual(titleMatched(synced, films).map(f => f.title), ['Obsession']);
  assert.deepEqual(titleMatched(entries, { ...films, [ob]: { tmdb_id: 1, manual: true } }).map(f => f.title), ['Adolescence']);
  assert.equal(isSeries({ media: 'tv' }), true);
  assert.equal(isSeries({ tmdb_id: 949 }) || isSeries(null) || isSeries(undefined), false);
});

test('fixes by hand: shared only for films matched by title; one put back is asked for as TMDB has it', () => {
  const ob = filmKeyOf('Obsession', '2025');
  const { entries } = mergeWatches([], [
    { title: 'Obsession', year: '2025', date: '2026-06-01' },
    { title: 'Heat', year: '1995', date: '2026-01-01', tmdb_id: 949 },
  ], 'export');
  assert.equal(byTitle(entries, ob), true);
  assert.equal(byTitle(entries, filmKeyOf('Heat', '1995')), false);      // the feed gave its id
  assert.equal(byTitle(entries, 'nothing|1990'), false);
  const back = entries.map(e => (e.filmKey === ob ? { ...e, own: true } : e));
  assert.deepEqual(unmatchedFilms(back, {}).find(f => f.key === ob), { key: ob, title: 'Obsession', year: '2025', own: true });
  // Still its own after another watch comes in.
  const { entries: later } = mergeWatches(back, [{ title: 'Obsession', year: '2025', date: '2026-07-01' }], 'export');
  assert.equal(unmatchedFilms(later, {}).find(f => f.key === ob).own, true);
});

test('weeks: ISO weeks, folded like the chart', () => {
  assert.equal(isoWeek(parseDay('2024-12-30')), 1);
  assert.equal(isoWeek(parseDay('2021-01-01')), 53);
  assert.equal(isoWeek(parseDay('2023-01-01')), 52);
  assert.equal(chartWeek(parseDay('2021-01-01')), 1);
  assert.equal(chartWeek(parseDay('2024-12-30')), 52);
  assert.equal(weekLabel(2024, 1), 'Week 1 · 1–7 Jan');
});

test('stats: the numbers DailyTrack shows', async () => {
  const { watches } = await readExport(await exportZip());
  const { entries } = mergeWatches([], watches, 'export');
  const films = {
    [filmKeyOf('Heat', '1995')]: { tmdb_id: 949, runtime: 170, release_date: '1995-12-15', release_year: 1995, language: 'en', director: 'Michael Mann', genres: ['Crime', 'Drama'], poster_path: '/h.jpg' },
    [filmKeyOf('Crouching Tiger, Hidden Dragon', '2000')]: { tmdb_id: 146, runtime: 120, release_date: '2000-07-06', release_year: 2000, language: 'zh', director: 'Ang Lee', genres: ['Action'] },
    [filmKeyOf('Paterson', '2016')]: null,
  };
  const today = new Date(2024, 11, 31);
  const s = computeStats(entries, films, '2024', today);
  assert.equal(s.films_logged, 2);
  assert.equal(s.total_entries, 3);
  assert.equal(s.total_likes, 1);
  assert.equal(s.total_hours, Math.round(((170 + 120 + 170) / 60) * 10) / 10);
  assert.deepEqual(s.highest_rated.map(m => [m.name, m.rating]), [['Crouching Tiger, Hidden Dragon', 5], ['Heat', 4.5]]);
  assert.deepEqual(s.most_rewatched.map(m => [m.name, m.watch_count]), [['Heat', 2]]);
  assert.equal(s.theatre_stats.total_visits, 1);
  assert.deepEqual(s.theatre_stats.supplementary_tags, { imax: 1 });
  assert.deepEqual(s.longest_streak, { length: 2, start: 'Jan 01, 2024', end: 'Jan 02, 2024' });
  assert.deepEqual(s.rating_distribution, { '4.5': 1, '5.0': 1, '4.0': 1 });
  assert.equal(s.by_month[0], 2);
  assert.equal(s.by_day.reduce((a, b) => a + b, 0), 3);
  assert.equal(s.extremes.longest.name, 'Heat');
  assert.equal(s.extremes.oldest.name, 'Heat');
  assert.equal(s.extremes.newest.name, 'Crouching Tiger, Hidden Dragon');
  assert.deepEqual(s.films_by_language.map(l => l.language).sort(), ['Chinese', 'English']);
  assert.deepEqual(s.wrapped.top_directors[0], { name: 'Michael Mann', count: 2, films: 1 });
  assert.equal(s.wrapped.five_stars, 1);

  const all = computeStats(entries, films, 'all', today);
  assert.deepEqual(all.available_years, [2024, 2023]);
  assert.deepEqual(all.films_by_year, [{ year: 2023, count: 1 }, { year: 2024, count: 2 }]);
  assert.equal(all.films_by_language.find(l => l.code === 'unknown').count, 1);
});

test('story: top fives by rating then heart, directors by films watched', () => {
  const films = {}, entries = [];
  const add = (title, year, director, rating, liked = false) => {
    const filmKey = filmKeyOf(title, year);
    films[filmKey] = { tmdb_id: entries.length + 1, release_year: Number(year), director };
    entries.push({ id: title, filmKey, title, year, date: '2026-03-01', rating, liked, tags: [] });
  };
  add('New A', '2026', 'One Film Wonder', 5);
  add('New B', '2026', 'Adds Up', 5, true);
  add('New C', '2026', 'Adds Up', 2);
  add('Old A', '1999', 'Better Liked', 4);
  add('Old B', '2001', 'Better Liked', 4.5);
  add('Old C', '2002', 'Most Watched', 1);
  add('Old D', '2003', 'Most Watched', 1);
  add('Old E', '2004', 'Most Watched', 1);
  const s = computeStats(entries, films, '2026', new Date(2026, 11, 8));
  assert.deepEqual(s.highest_rated_by.new.map(m => m.name), ['New B', 'New A', 'New C']);
  assert.deepEqual(s.highest_rated_by.old.slice(0, 2).map(m => m.name), ['Old B', 'Old A']);
  // Fewer than five: nobody missed out. Past five: whoever ties with the fifth is named.
  assert.deepEqual([s.wrapped.top_released.films.length, s.wrapped.top_released.also], [3, []]);
  assert.deepEqual([s.wrapped.top_older.films.length, s.wrapped.top_older.also], [5, []]);
  add('Old F', '2005', 'Someone', 1);
  add('Old G', '2006', 'Someone', 0.5);
  const more = computeStats(entries, films, '2026', new Date(2026, 11, 8)).wrapped;
  assert.deepEqual([more.top_older.films.length, more.top_older.also.map(m => m.name)], [5, ['Old F']]);
  assert.deepEqual(computeStats(entries, films, 'all').wrapped.top_released, { films: [], also: [] });
  assert.deepEqual(s.wrapped.top_directors.map(d => [d.name, d.count]),
    [['Most Watched', 3], ['Better Liked', 2], ['Adds Up', 2], ['One Film Wonder', 1]]);
});

test('story: the book has every film in order, and stops at the favourites', () => {
  const films = {}, entries = [];
  const add = (title, date, rating, more = {}) => {
    const filmKey = filmKeyOf(title, '2020');
    films[filmKey] = { tmdb_id: 1, release_year: 2020 };
    entries.push({ id: title + date, filmKey, title, year: '2020', date, rating, tags: [], ...more });
  };
  add('A', '2026-01-02', 5);
  add('B', '2026-01-05', 5);
  add('C', '2026-02-01', 5, { liked: true });
  add('B', '2026-02-03', 5);
  add('D', '2026-02-04', 3);
  add('E', '2026-02-05', null);
  const w = computeStats(entries, films, '2026', new Date(2026, 11, 8)).wrapped;
  assert.deepEqual(w.reel.map(m => [m.name, m.date]), [['A', '2026-01-02'], ['B', '2026-01-05'], ['C', '2026-02-01'], ['D', '2026-02-04'], ['E', '2026-02-05']]);
  assert.deepEqual(w.contenders, []);                                          // none of them are the year's own
  assert.deepEqual(computeStats(entries, films, 'all').wrapped.contenders.map(m => m.name), ['C', 'B', 'A', 'D']);        // the heart, then watched twice
  // Three kinds: B was there the year before, and E starts as a rewatch.
  add('B', '2025-05-05', 4);
  entries.unshift(entries.pop());
  entries.find(e => e.title === 'E').rewatch = true;
  films[filmKeyOf('A', '2020')].release_year = 2026;
  const three = computeStats(entries, films, '2026', new Date(2026, 11, 8)).wrapped;
  assert.deepEqual([three.kinds, three.reel.map(m => m.kind)], [{ new: 1, old: 2, again: 2 }, ['new', 'again', 'old', 'old', 'again']]);
  assert.deepEqual(three.again.map(m => [m.name, m.times]), [['B', 2], ['E', 1]]);           // that year's watches
  assert.deepEqual(three.top_older.films.map(m => m.name), ['C', 'D']);
  // A month's best, all rated 5: new before old before a rewatch, whatever has a heart.
  const bestIn = () => computeStats(entries, films, '2026', new Date(2026, 11, 8)).month_best.map(m => m?.name);
  entries.find(e => e.title === 'B' && e.date === '2026-01-05').liked = true;
  assert.deepEqual(bestIn().slice(0, 3), ['A', 'C', undefined]);
  add('A', '2026-03-01', 5);
  add('F', '2026-03-02', 5);
  assert.deepEqual(bestIn()[2], 'F');                                          // A is a rewatch by then

  for (const n of [1, 2, 5, 24, 185, 900]) {
    const reel = Array.from({ length: n }, (_, i) => ({ name: `Film ${i}`, rating: i % 9 === 4 ? 5 : 3, liked: i % 4 === 0 }));
    const { films: inside, leaves, stops, length } = flipPlan(reel);
    assert.equal(inside.length, Math.min(n, 200));
    assert.deepEqual([inside[0].nth, inside[inside.length - 1].nth], [1, n]);
    assert.equal(leaves.length, Math.ceil((inside.length + 1) / 2));
    assert.ok(leaves.every((l, i) => !i || (l.start > leaves[i - 1].start && l.start + l.ms > leaves[i - 1].start + leaves[i - 1].ms)), 'leaves turn in order');
    assert.ok(stops.every(s => s.film.rating === 5 && inside[s.page - 1] === s.film));
    assert.equal(stops.length, { 1: 0, 2: 0, 5: 1, 24: 3, 185: 4, 900: 4 }[n]);
    assert.ok(length < 18000, `${n} films take ${length} ms`);
    if (process.env.SHOW) console.log(n, leaves.length, 'leaves', Math.round(length), 'ms, sharp', flipPlan(reel).slow.size);
  }
});

test('new releases: out this year, or last year and online this year; first day: a premiere too', () => {
  const on = (date, more = {}) => ({ filmKey: 'f', year: '2025', date, tags: [], ...more });
  const film = (more) => ({ release_year: 2025, countries: ['US'], ...more });
  const isNew = (f, more) => isNewIn(2026, f, on('2026-02-10', more), 'IN');
  assert.ok(isNew(film({ release_year: 2026 }), { rewatch: true }));
  assert.ok(isNew(film({ online: { IN: '2026-01-30', US: '2025-12-20' } })));          // where you are comes first
  assert.ok(!isNew(film({ online: { IN: '2025-12-31', US: '2026-01-30' } })));
  assert.ok(!isNew(film({ online: { US: '2025-11-30', FR: '2026-01-30' } })));         // then its own country
  assert.ok(isNew(film({ online: { FR: '2026-03-30', DE: '2026-01-02' } })));          // then whichever was first
  // Already seen: last year's, whether or not the diary calls it a rewatch.
  assert.ok(!isNew(film({ online: { IN: '2026-01-30' } }), { rewatch: true }));
  assert.ok(!isNew(film({ online: { IN: '2026-01-30' } }), { date: '2025-12-19' }));
  assert.ok(!isNew(film({ release_year: 2024, online: { IN: '2026-01-30' } })));
  assert.ok(!isNew(film({})) && !isNew(null) && isNewIn(2025, null, on('2025-03-01'), 'IN'));

  const films = { f: film({ online: { IN: '2026-01-30' } }) }, entries = [{ ...on('2026-02-10', { rating: 5 }), id: 'f', title: 'F' }];
  const s = computeStats(entries, films, '2026', new Date(2026, 11, 8), 'IN');
  assert.deepEqual([s.highest_rated_by.new.length, s.highest_rated_by.old.length, s.wrapped.top_released.films.length, s.wrapped.top_older.films.length, s.wrapped.reel[0].kind], [1, 0, 1, 0, 'new']);
  assert.equal(applyFilter(entries, films, { newRelease: true }, contextOf(entries, 'IN')).length, 1);
  const twice = [{ ...entries[0], id: 'before', date: '2025-12-19' }, ...entries];
  const again = computeStats(twice, films, '2026', new Date(2026, 11, 8), 'IN');
  assert.deepEqual([again.highest_rated_by.new.length, again.highest_rated_by.old.length, again.highest_rated_by.again.length, again.wrapped.reel[0].kind], [0, 0, 1, 'again']);
  assert.deepEqual(applyFilter(twice, films, { newRelease: true }, contextOf(twice, 'IN')).map(e => e.date), ['2025-12-19']);

  const out = film({ releases: { IN: '2026-01-15' }, premieres: { IN: ['2025-12-12'], US: ['2026-01-08', '2026-01-16'], FR: ['2026-01-05'] } });
  const first = (date) => isFirstDay(on(date), out, 'IN');
  assert.deepEqual(['2026-01-15', '2025-12-12', '2026-01-08'].map(first), [true, true, true]);
  assert.deepEqual(['2026-01-16', '2026-01-05', '2026-01-09'].map(first), [false, false, false]);      // after it was out, elsewhere, no premiere
  // The Paradise: paid previews on the 23rd (TMDB's limited release), out everywhere on the 24th.
  const paradise = film({ countries: ['IN'], releases: { IN: '2026-09-23' }, theatrical: { IN: ['2026-09-24'] } });
  assert.deepEqual(['2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25'].map(day => isFirstDay(on(day), paradise, 'IN')), [true, true, true, false]);
  assert.equal(isFirstDay(on('2026-09-25'), { ...paradise, theatrical: { IN: ['2026-09-25'] } }, 'US'), true);    // the film's own country
});

test('theatre visits to ask about: from the feed, not answered, and the likely ones', () => {
  const feed = [{ title: 'Leo', year: '2023', date: '2023-10-20' }, { title: 'Heat', year: '1995', date: '2023-11-02' }];
  const { entries } = mergeWatches(mergeWatches([], [{ title: 'Jawan', year: '2023', date: '2023-09-07' }], 'export').entries, feed, 'rss');
  const unknown = (list) => theatreUnknown(list).map(e => e.title);
  assert.deepEqual(unknown(entries), ['Leo', 'Heat']);
  assert.deepEqual(unknown(entries.map(e => (e.title === 'Leo' ? { ...e, theatre: false } : { ...e, theatreAsked: true }))), []);
  // An export that has the watch settles it, and its tag counts even after "none of them".
  const asked = entries.map(e => ({ ...e, theatreAsked: e.source === 'rss' || undefined }));
  const { entries: later, updated } = mergeWatches(asked, [{ ...feed[0], tags: ['theatre'] }, feed[1]], 'export');
  assert.deepEqual([later.filter(isTheatre).map(e => e.title), updated, unknown(later.map(e => ({ ...e, theatreAsked: undefined, tags: [] })))], [['Leo'], 1, []]);

  const leo = { releases: { IN: '2023-10-19' }, online: { IN: '2023-11-24' } };
  const showing = (date, film = leo) => wasShowing({ date }, film, 'IN');
  assert.deepEqual(['2023-10-17', '2023-10-18', '2023-11-23', '2023-11-24'].map(d => showing(d)), [false, true, true, false]);
  assert.deepEqual([showing('2023-12-14', { releases: { IN: '2023-10-19' } }), showing('2023-12-15', { releases: { IN: '2023-10-19' } }), showing('2023-12-15', null)], [true, false, false]);
  assert.equal(showing('2026-01-30', { releases: { IN: '2026-01-30' }, online: { IN: '2026-01-30' } }), false);        // straight to online
});

test('face-off: the two best meet last, and everyone ends up with a place', () => {
  const play = (n, won) => {
    const draw = drawOf(Array.from({ length: n }, (_, i) => i + 1)), winners = [];
    for (let m = 0; m < n - 1; m++) winners.push(won(pairIn(draw, winners, m)));
    return placesOf(draw, winners);
  };
  const better = (pair) => Math.min(...pair), worse = (pair) => Math.max(...pair);
  assert.deepEqual(play(8, better), [1, 2, 4, 3, 8, 7, 5, 6]);
  assert.deepEqual([play(8, worse)[0], new Set(play(8, worse)).size, play(4, better), play(2, worse)], [8, 8, [1, 2, 4, 3], [2, 1]]);
});

test('more stats: people, release days, last year, milestones, places and decades', () => {
  const person = (name, photo = null) => ({ name, photo });
  const films = {}, entries = [];
  const add = (title, date, film = {}, entry = {}) => {
    const filmKey = filmKeyOf(title, film.release_year || 2026);
    films[filmKey] ||= { tmdb_id: entries.length + 1, runtime: 120, release_year: 2026, ...film };
    entries.push({ id: `${title}@${date}`, filmKey, title, year: '2026', date, rating: 4, tags: [], ...entry });
  };
  const anirudh = [person('Anirudh', '/a.jpg')];
  add('Last year', '2025-02-01', { release_year: 2025 });
  add('Late last year', '2025-11-01', { release_year: 2025 });
  add('Day one', '2026-01-10', { releases: { IN: '2026-01-10', US: '2026-01-05' }, countries: ['IN'], composers: anirudh, cast: [person('Vijay'), person('Trisha'), person('Arjun'), person('Yogi Babu')] });
  add('Preview', '2026-01-14', { releases: { IN: '2026-01-15' }, countries: ['US', 'GB'], composers: anirudh, cast: [person('Vijay'), person('Simran'), person('Nassar'), person('Yogi Babu')] }, { tags: ['theatre'] });
  add('Night before', '2026-01-20', { releases: { IN: '2026-01-21' } });          // no theatre tag needed
  add('Weekend', '2026-01-25', { releases: { IN: '2026-01-23' }, directors: [person('Joel Coen'), person('Ethan Coen')] });
  add('No date here', '2026-02-01', { releases: { US: '2026-02-01' }, countries: ['US'], release_year: 1994, director: 'Ethan Coen' });
  add('Day one', '2026-02-02');
  const s = computeStats(entries, films, '2026', new Date(2026, 5, 1), 'IN');
  assert.deepEqual(s.first_day.map(m => m.name), ['Day one', 'Preview', 'Night before', 'No date here']);
  assert.equal(s.first_days, 1);
  assert.deepEqual(s.people.composers, [{ name: 'Anirudh', photo: '/a.jpg', count: 3, films: 2 }]);
  // Only the leads (Yogi Babu is in both films, billed fourth), and 'Day one' was watched twice.
  assert.deepEqual(s.people.leads.map(p => [p.name, p.count]), [['Vijay', 3], ['Arjun', 2], ['Trisha', 2], ['Nassar', 1], ['Simran', 1]]);
  assert.deepEqual(s.people.directors.map(p => [p.name, p.count]), [['Ethan Coen', 2], ['Joel Coen', 1]]);
  assert.deepEqual([s.compare.before, s.compare.soFar, s.compare.now.films, s.compare.then.films], [2025, true, 5, 1]);
  assert.deepEqual([s.compare.until, s.compare.whole], ['2025-06-01', 2]);
  assert.deepEqual(s.films_by_country, [{ code: 'US', count: 2 }, { code: 'GB', count: 1 }, { code: 'IN', count: 1 }]);
  assert.deepEqual(s.films_by_decade.map(d => [d.decade, d.count]), [[2020, 4], [1990, 1]]);
  assert.ok(s.films_by_decade[0].top.length === 3 && s.month_best.every((m, i) => !!m === s.by_month[i] > 0));
  assert.deepEqual([s.milestones.map(m => [m.n, m.name]), s.next_milestone], [[[1, 'Day one']], { n: 25, left: 20 }]);
  assert.deepEqual(s.by_date['2026-02-02'], ['Day one']);
  assert.deepEqual(s.theatre_days, ['2026-01-14']);
  assert.equal(computeStats(entries, films, '2025', new Date(2026, 5, 1)).compare, null);
  assert.deepEqual(outdatedFilms(entries.slice(2, 4), { ...films, [entries[2].filmKey]: { tmdb_id: 3, facts: 2 } }, 2), [{ key: entries[3].filmKey, title: '', tmdb_id: 4 }]);
});

test('country: from the time zone, whatever the browser speaks', () => {
  assert.equal(homeCountry('Asia/Kolkata', 'en-US'), 'IN');
  assert.equal(homeCountry('Europe/London', 'en-US'), 'GB');
  assert.equal(homeCountry('America/Chicago', 'ta-IN'), 'US');
  assert.equal(homeCountry('UTC', 'fr-FR'), 'FR');
  assert.equal(countryLabel('IN'), 'India');
});

test('a film Letterboxd renamed counts once, and so does a watch both names have', () => {
  const watch = (title, year, date, more = {}) => ({ id: `${title}@${date}`, filmKey: filmKeyOf(title, year), title, year, date, rating: null, tags: [], theatre: null, ...more });
  const entries = [watch('F1', '2025', '2025-06-27', { tags: ['theatre'] }), watch('F1: The Movie', '2025', '2025-06-27', { rating: 4 }),
    watch('F1: The Movie', '2025', '2025-09-01'), watch('Heat', '1995', '2025-09-02'), watch('Wrongly Matched', '1995', '2025-09-03')];
  const films = { 'f1|2025': { tmdb_id: 1 }, 'f1: the movie|2025': { tmdb_id: 1 }, 'heat|1995': { tmdb_id: 2 }, 'wrongly matched|1995': { tmdb_id: 2 } };
  const merged = oneFilmEach(entries, films);
  assert.deepEqual(merged.map(e => [e.filmKey, e.date]), [['f1|2025', '2025-06-27'], ['f1|2025', '2025-09-01'], ['heat|1995', '2025-09-02'], ['wrongly matched|1995', '2025-09-03']]);
  assert.deepEqual([merged[0].rating, merged[0].tags], [4, ['theatre']]);
});

test('films page: filters add up, and each choice counts what it would show', () => {
  const films = {
    vikram: { release_year: 2022, language: 'ta', countries: ['IN'], genres: ['Action'], runtime: 174, cast: [{ name: 'Kamal Haasan' }], composers: [{ name: 'Anirudh' }], releases: { IN: '2022-06-03' } },
    heat: { release_year: 1995, language: 'en', countries: ['US'], genres: ['Action', 'Crime'], runtime: 170, cast: [{ name: 'Al Pacino' }], director: 'Michael Mann' },
  };
  const watch = (filmKey, date, more = {}) => ({ id: `${filmKey}@${date}`, filmKey, title: filmKey, year: '', date, rating: 4, tags: [], ...more });
  const entries = [
    watch('vikram', '2022-06-03', { tags: ['theatre'] }), watch('vikram', '2022-06-05', { rewatch: true, rating: null }),
    watch('heat', '2022-06-05', { rating: 5 }), watch('unknown', '2023-01-02'),
  ];
  const context = contextOf(entries, 'IN');
  const show = (filter, q) => applyFilter(entries, films, filter, context, q).map(e => e.id);
  assert.equal(show({ year: 'all' }).length, 4);
  assert.deepEqual(show({ year: 2022, weekday: 6 }), ['vikram@2022-06-05', 'heat@2022-06-05']);
  assert.deepEqual(show({ perDay: 2, genre: 'Crime' }), ['heat@2022-06-05']);
  assert.deepEqual(show({ composers: 'Anirudh', firstDay: true, theatre: true }), ['vikram@2022-06-03']);
  assert.deepEqual(show({ directors: 'Michael Mann' }), ['heat@2022-06-05']);
  assert.deepEqual(show({ from: '2022-06-05' }), ['vikram@2022-06-05', 'heat@2022-06-05', 'unknown@2023-01-02']);
  assert.deepEqual(show({ from: '2022-06-04', to: '2022-06-05', genre: 'Crime' }), ['heat@2022-06-05']);
  assert.deepEqual(withDates({ year: '2022' }, '2022-06-04', '2022-06-30'), { year: '2022', from: '2022-06-04', to: '2022-06-30' });
  assert.deepEqual(withDates({ year: '2022' }, '2021-12-01', null), { year: 'all', from: '2021-12-01', to: null });
  assert.deepEqual([datesText({}), datesText({ to: '2022-06-04' })], [null, 'Until 4 Jun 2022']);
  assert.deepEqual(show({ newRelease: true }), ['vikram@2022-06-03', 'vikram@2022-06-05']);
  assert.deepEqual(show({ rating: 0 }), ['vikram@2022-06-05']);
  assert.equal(show({}, 'kamal').length, 2);
  assert.deepEqual([listsFilms({ year: '2022' }), listsFilms({ year: '2022', view: 'watches' })], [true, false]);
  assert.deepEqual(choicesFor('genre', entries, films, { year: '2022' }, context).map(c => [c.value, c.count]), [['Action', 2], ['Crime', 1]]);
  assert.deepEqual(choicesFor('rating', entries, films, { rating: 5 }, context).filter(c => c.count).map(c => [c.text, c.count]), [['★★★★★', 1], ['★★★★', 2], ['Not rated', 1]]);
  assert.equal(choicesFor('composers', entries, films, { view: 'watches' }, context)[0].count, 1);      // one film, watched twice
  // Several picks: any of them, or all at once.
  assert.equal(show({ language: ['ta', 'en'] }).length, 3);
  assert.equal(show({ year: ['2022', '2023'], rating: [4, 5] }).length, 3);
  assert.equal(show({ genre: ['Action', 'Crime'] }).length, 3);
  assert.deepEqual(show({ genre: ['Action', 'Crime'], together: { genre: true } }), ['heat@2022-06-05']);
  assert.equal(show({ genre: [], year: [] }).length, 4);
  const says = (key, filter) => textOf(FILTERS.find(f => f.key === key), filter);
  assert.deepEqual([says('language', { language: ['ta', 'en'] }), says('rating', { rating: RATINGS.filter(r => r >= 3.5) }), says('rating', { rating: 4.5 }), says('rating', { rating: [5] }), says('genre', {})],
    ['Tamil +1', '★★★½ & up', '★★★★½', '★★★★★', null]);
  for (const f of FILTERS) {
    for (const c of choicesFor(f.key, entries, films, {}, context)) {
      const found = applyFilter(entries, films, { [f.key]: c.value }, context);
      assert.equal(new Set(found.map(e => e.filmKey)).size, c.count, `${f.key}: ${c.text}`);
    }
  }
  const sorted = (value) => [...entries].sort((a, b) => SORTS.find(s => s.value === value).cmp(a, b, films)).map(e => e.filmKey);
  assert.deepEqual(sorted('shortest'), ['heat', 'vikram', 'vikram', 'unknown']);
  assert.equal(sorted('lowest').at(-1), 'vikram');
});

test('settings: the profile favourites and the films of the year, kept apart', () => {
  const four = [{ title: 'Alien', year: '1979' }, { title: 'Heat', year: '1995' }];
  assert.deepEqual(untangle({ favourites: four }), { favourites: {}, topFour: four });
  // A film of the year chosen after an import spread the list among the years.
  assert.deepEqual(untangle({ favourites: { ...four, 2026: ['heat-1995'] } }), { favourites: { 2026: ['heat-1995'] }, topFour: four });
  const fine = { favourites: { 2025: ['alien-1979'], all: ['heat-1995'] }, topFour: four };
  assert.equal(untangle(fine), fine);
  assert.deepEqual(untangle({ theme: 'lb' }), { theme: 'lb' });
});

test('tags: learnt from what went with what before, each with why', () => {
  let n = 0;
  const films = {};
  const watch = (film, tags, theatre = true) => {
    const filmKey = `f${n}|2025`;
    films[filmKey] = { language: 'en', genres: [], countries: [], directors: [], cast: [], composers: [], ...film };
    return { id: `w${n++}`, filmKey, title: 'A film', date: '2025-03-01', tags, theatre };
  };
  const anirudh = [{ name: 'Anirudh Ravichander' }], nolan = [{ name: 'Christopher Nolan' }];
  const diary = [
    ...Array.from({ length: 24 }, (_, i) => watch({ language: 'ta' }, ['tamil', ...(i % 2 ? ['ags cinemas'] : [])])),
    ...Array.from({ length: 6 }, () => watch({ language: 'ta', composers: anirudh }, ['tamil', 'anirudh'])),
    ...Array.from({ length: 3 }, () => watch({ language: 'te', composers: anirudh }, ['anirudh', 'telugu'])),
    ...Array.from({ length: 6 }, () => watch({ language: 'hi' }, ['hindi', 'pvr'])),
    ...Array.from({ length: 4 }, () => watch({ directors: nolan }, ['imax', 'theatre'])),
    ...Array.from({ length: 8 }, () => watch({}, ['with friends'], false)),
  ];
  const model = learnTags(diary, films, 'IN');
  const ask = (film, id) => { films[`${id}|2025`] = { language: 'en', genres: [], countries: [], directors: [], cast: [], composers: [], ...film }; return { id, filmKey: `${id}|2025`, date: '2026-01-10', tags: [], theatre: true }; };
  const tamil = ask({ language: 'ta' }, 'new-ta'), telugu = ask({ language: 'te', composers: anirudh }, 'new-te'), heist = ask({ directors: nolan }, 'new-nolan');
  const fits = (targets) => Object.fromEntries(suggestTags(targets, model).filter(r => r.fit.length).map(r => [r.key, r.why]));
  // A Tamil film: what Tamil films got, and why. Not the composer's tag: nothing says it's his.
  assert.match(fits([tamil]).tamil, /^30 of 30 Tamil films$/);
  assert.ok(!('anirudh' in fits([tamil])) && !('hindi' in fits([tamil])));
  // A Telugu film he scored: his tag, from the films he scored, whatever their language; not "tamil".
  assert.match(fits([telugu]).anirudh, /films scored by Anirudh Ravichander$/);
  assert.ok(!('tamil' in fits([telugu])));
  // A director's films always seen in IMAX. The theatre tag itself is counted, never offered.
  assert.match(fits([heist]).imax, /^4 of 4 films by Christopher Nolan$/);
  assert.ok(!suggestTags([heist], model).some(r => r.key === 'theatre'));
  // Two films at once: each tag fits the one its pattern is about.
  const both = suggestTags([tamil, heist], model);
  assert.deepEqual(both.find(r => r.key === 'tamil').fit, ['new-ta']);
  assert.deepEqual(both.find(r => r.key === 'imax').fit, ['new-nolan']);
  // As typed, and kept once whatever the case, here and when an export brings it again.
  assert.equal(cleanTag('  Big   Screen '), 'big screen');
  assert.deepEqual(unionTags(['tamil', 'PVR'], ['Tamil', 'imax', 'pvr']), ['tamil', 'PVR', 'imax']);
  const mine = mergeWatches([], [{ title: 'Leo', year: '2023', date: '2023-10-19', tags: ['tamil'] }], 'rss').entries;
  const after = mergeWatches(mine, [{ title: 'Leo', year: '2023', date: '2023-10-19', tags: ['Tamil', 'theatre'] }], 'export').entries;
  assert.deepEqual(after[0].tags, ['tamil', 'theatre']);
});

test('feed: a log changed on Letterboxd moves here, one deleted there goes', () => {
  const item = (title, year, date, log, logged) => ({ title, year, date, log, logged, tags: [] });
  const feed1 = [
    item('Leo', '2023', '2026-12-05', '3', '2026-12-05T20:00:00Z'),
    item('Heat', '1995', '2026-12-04', '2', '2026-12-04T20:00:00Z'),
    item('Alien', '1979', '2026-12-03', '1', '2026-12-03T20:00:00Z'),
    item('Kaithi', '2019', '2026-12-01', '0', '2026-12-01T20:00:00Z'),
  ];
  let { entries } = mergeWatches([], feed1, 'rss');
  entries = entries.map(e => (e.title === 'Leo' ? { ...e, theatre: true, theatreAsked: true, tags: ['tamil'] } : e));  // said here
  entries = mergeWatches(entries, [{ title: 'Jaws', year: '1975', date: '2020-01-01', tags: [] }], 'export').entries;
  // The next sync: Leo's date changed (the same log), Heat deleted, Vikram new, Kaithi out of the feed's sight.
  const feed2 = [
    item('Vikram', '2022', '2026-12-06', '4', '2026-12-06T20:00:00Z'),
    item('Leo', '2023', '2026-12-02', '3', '2026-12-05T20:00:00Z'),
    item('Alien', '1979', '2026-12-03', '1', '2026-12-03T20:00:00Z'),
  ];
  const m = mergeWatches(entries, feed2, 'rss');
  assert.equal(m.added, 1);
  assert.deepEqual(m.moved, ['leo|2023@2026-12-02']);
  const leos = m.entries.filter(e => e.title === 'Leo');
  assert.deepEqual(leos.map(e => [e.date, e.theatre, e.tags]), [['2026-12-02', true, ['tamil']]]);
  const { entries: after, removed } = dropGone(m.entries, feed2);
  assert.deepEqual(removed, ['heat|1995@2026-12-04']);
  assert.deepEqual(after.map(e => e.title).sort(), ['Alien', 'Jaws', 'Kaithi', 'Leo', 'Vikram']);
  // A feed that doesn't say when its logs were made (an older server), or an empty one, removes nothing.
  assert.equal(dropGone(m.entries, feed2.map(({ logged: _, ...w }) => w)).removed.length, 0);
  assert.equal(dropGone(m.entries, []).removed.length, 0);
});
