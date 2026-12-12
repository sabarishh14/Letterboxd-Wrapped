/**
 * The app's state: the diary, the matched films and settings, loaded from this
 * browser's storage, and everything that changes them (import, sync, theatre
 * marks, theme, clearing).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchFeed, matchFilms, ping, shareFix } from './lib/api.js';
import { clearAll, load, persistent, save } from './lib/db.js';
import { byTitle, dropGone, isTheatre, mergeWatches, outdatedFilms, titleMatched, unionTags, unmatchedFilms } from './lib/diary.js';
import { ExportError, readExport, usernameOf } from './lib/letterboxdExport.js';
import { untangle } from './lib/settings.js';
import { themeOf } from './lib/themes.js';

const Store = createContext(null);
const DEFAULT_SETTINGS = { username: '', theme: themeOf(), lastSync: null };
// Opening the app, or coming back to it, syncs if the last sync is older than this: the server keeps
// a feed this long anyway (letterboxd.py, FRESH_SECONDS), so sooner would only get the same copy.
const AUTO_SYNC_MINUTES = 2;
// How films are matched by title. Raised when matching gets better, so films matched the old way
// are looked up once more. 2: an exact name over the first result, Letterboxd's festival years,
// series (Obsession was a short of the same name; Adolescence a film). 3: no more guesses (Chernobyl
// was Mother of Chernobyl), and series told apart from films of the same name. 4: of two films of one
// name and year, the one from the visitor's country (Leo, 2023, in India is the Tamil one). 5: a name
// spelled just so, symbols and all (#Home is the Malayalam film, not Home). The server does the
// matching (tmdb.py, MATCHER) and can be behind the website, so a diary counts as checked only by a
// server that's caught up. Not in DEFAULT_SETTINGS: a diary from before has none, and is checked again.
const MATCH_VERSION = 5;
// What's known about each film (tmdb.py, FACTS). 2: the cast, the music, countries and release days.
// 3: when it came online, and its premieres. 4: its main release, after paid previews.
const FACTS = 4;

/** A fix made by hand, shared when the film's matched by its title (byTitle): the feed's own id needs none. */
function share(entries, filmKey, choice) {
  const watch = entries.find(e => e.filmKey === filmKey);
  if (watch && byTitle(entries, filmKey)) shareFix(watch.title, watch.year, choice);
}

export function StoreProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState([]);
  const [films, setFilms] = useState({});
  const [watched, setWatched] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(null);         // {kind, label, done, total, last}
  const [notice, setNotice] = useState(null);     // {tone, text}
  const [fresh, setFresh] = useState([]);           // ids of the watches the last sync brought in
  const state = useRef({ entries: [], films: {} });
  const server = useRef(null);                    // what the server said when the page opened (a promise)

  useEffect(() => {
    (async () => {
      const [e, f, w, s] = await Promise.all([load('entries', []), load('films', {}), load('watched', []), load('settings', {})]);
      state.current = { entries: e, films: f };
      setEntries(e); setFilms(f); setWatched(w);
      setSettings({ ...DEFAULT_SETTINGS, ...untangle(s), theme: themeOf(s.theme) });
      setReady(true);
    })();
    server.current = ping();
  }, []);

  // A notice says its piece and goes (a problem stays a little longer).
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), notice.tone === 'bad' ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  const updateSettings = useCallback((patch) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      save('settings', next);
      return next;
    });
  }, []);

  const keepEntries = useCallback(async (next) => {
    state.current.entries = next;
    setEntries(next);
    await save('entries', next);
  }, []);

  /** Notes which way the films just looked up were matched. */
  const noteMatched = useCallback(async () => {
    updateSettings({ matchVersion: (await server.current)?.match || 1 });
  }, [updateSettings]);

  /** Matches every film the diary names that isn't matched yet, showing progress. */
  const matchMissing = useCallback(async (label, { quiet = false, fresh = false } = {}) => {
    const wanted = unmatchedFilms(state.current.entries, state.current.films);
    if (!wanted.length) return 0;
    setBusy({ kind: 'match', label, done: 0, total: wanted.length, quiet });
    await matchFilms(wanted, async ({ done, total, films: part, last }) => {
      state.current.films = { ...state.current.films, ...part };
      setFilms(state.current.films);
      await save('films', state.current.films);
      setBusy({ kind: 'match', label, done, total, last, quiet });
    }, { fresh });
    return wanted.length;
  }, []);

  /** Looks up the films still missing. A failure comes back as its message: the watches are kept either way. */
  const lookUp = useCallback(async (label, quiet = false) => {
    try {
      await matchMissing(label, { quiet });
      return null;
    } catch (e) {
      return e.message;
    }
  }, [matchMissing]);

  /** The first visit: their export (as readExport gives it), and whose it is when known. Returns
   *  what's wrong with the username, or null once the diary is in. */
  const setUp = useCallback(async (username, exported) => {
    const name = usernameOf(username);
    setNotice(null);
    setBusy({ kind: 'sync', label: name ? `Finding @${name}` : 'Reading your diary' });
    try {
      let feed = [], feedProblem = null;
      if (name) try {
        ({ entries: feed } = await fetchFeed(name));
      } catch (e) {
        // No such member is a typo, unless the export has the same name (their feed is just hidden).
        // Anything else is the server's trouble: the export is enough to start, and the feed comes later.
        if (e.status === 404 && name.toLowerCase() !== exported.username?.toLowerCase()) return e.message;
        feedProblem = e.message;
      }
      const { entries: history } = mergeWatches(state.current.entries, exported.watches, 'export');
      const { entries: next } = mergeWatches(history, feed, 'rss');
      updateSettings({ username: name, lastSync: feedProblem || !name ? null : Date.now(), ...(exported.favourites?.length && { topFour: exported.favourites }) });
      setWatched(exported.watched);
      await save('watched', exported.watched);
      await keepEntries(next);
      const problem = await lookUp('Finding your films');
      await noteMatched();
      const said = `${next.length.toLocaleString('en-IN')} ${next.length === 1 ? 'watch' : 'watches'} in`;
      if (problem) setNotice({ tone: 'bad', text: `${said}, but posters didn't load. ${problem}` });
      else if (feedProblem) setNotice({ tone: 'bad', text: `${said} from your export, but your Letterboxd feed couldn't be read. It's tried again next time you open this.` });
      else setNotice({ tone: 'good', text: name ? `${said}. New ones come in from @${name} automatically.` : `${said}.` });
      return null;
    } finally {
      setBusy(null);
    }
  }, [keepEntries, lookUp, noteMatched, updateSettings]);

  const importFile = useCallback(async (file) => {
    setNotice(null);
    setBusy({ kind: 'read', label: 'Reading your export' });
    try {
      const { watches, watched: onlyWatched, favourites } = await readExport(await file.arrayBuffer(), file.name);
      const first = !state.current.entries.length;
      if (favourites.length) updateSettings({ topFour: favourites });
      const { entries: next, added, updated } = mergeWatches(state.current.entries, watches, 'export');
      await keepEntries(next);
      setWatched(onlyWatched);
      await save('watched', onlyWatched);
      const problem = await lookUp('Finding your films');
      if (first) await noteMatched();
      const parts = [`${added.toLocaleString('en-IN')} new watches`];
      if (updated) parts.push(`${updated} updated`);
      setNotice(problem
        ? { tone: 'bad', text: `Imported ${parts.join(', ')}, but posters didn't load. ${problem}` }
        : { tone: 'good', text: `Imported ${parts.join(', ')}.` });
      return true;
    } catch (e) {
      setNotice({ tone: 'bad', text: e instanceof ExportError ? e.message : e.message || 'That import didn\'t work.' });
      return false;
    } finally {
      setBusy(null);
    }
  }, [keepEntries, lookUp, noteMatched, updateSettings]);

  const sync = useCallback(async (username, { quiet = false } = {}) => {
    const name = usernameOf(username ?? settings.username);
    if (!name) return false;
    setBusy({ kind: 'sync', label: `Reading @${name}'s diary`, quiet });
    if (!quiet) setNotice(null);
    try {
      const { entries: feed } = await fetchFeed(name);
      const first = !state.current.entries.length, before = new Set(state.current.entries.map(e => e.id));
      const { entries: merged, added, updated, moved } = mergeWatches(state.current.entries, feed, 'rss');
      // Deleted on Letterboxd since: gone here too.
      const { entries: next, removed } = dropGone(merged, feed);
      await keepEntries(next);
      updateSettings({ username: name, lastSync: Date.now() });
      const problem = await lookUp(quiet ? 'Finding new films' : 'Finding your films', quiet);
      if (first) await noteMatched();
      // Something new since the last sync: the app asks which of them were in a theatre.
      // (Added to any still waiting to be asked about, so a second sync doesn't push them out. One
      // moved to another day is only asked about if it hadn't been yet; one deleted isn't.)
      const kept = new Set(next.map(e => e.id)), shifted = new Set(moved);
      if (!first && (added || removed.length || moved.length)) {
        const ask = next.filter(e => !before.has(e.id) && (!shifted.has(e.id) || !e.theatreAsked)).map(e => e.id);
        setFresh(old => [...new Set([...old, ...ask])].filter(id => kept.has(id)));
      }
      const watches = (n) => (n === 1 ? 'watch' : 'watches');
      const news = [added && `${added} new ${watches(added)}`, moved.length && `${moved.length} ${watches(moved.length)} changed`,
        removed.length && `${removed.length} ${watches(removed.length)} deleted`].filter(Boolean);
      const said = news.length ? `${news.join(', ')} on Letterboxd` : updated ? `Up to date (${updated} filled in)` : 'Up to date';
      if (problem && !quiet) setNotice({ tone: 'bad', text: `${said}, but posters didn't load. ${problem}` });
      else if (!quiet || news.length) setNotice({ tone: 'good', text: `${said}.` });
      return true;
    } catch (e) {
      if (!quiet) setNotice({ tone: 'bad', text: e.message });
      return false;
    } finally {
      // A quiet sync clears only its own progress, never an import started meanwhile.
      setBusy(b => (quiet && !b?.quiet ? b : null));
    }
  }, [settings.username, keepEntries, lookUp, noteMatched, updateSettings]);

  /** Films matched by title before matching got better are looked up once more, in the
   *  background. A pick made by hand stands, even one made while this runs. */
  const relook = useCallback(async () => {
    if (((await server.current)?.match || 1) < MATCH_VERSION) return;  // the server's still the old one: next time
    const list = titleMatched(state.current.entries, state.current.films);
    const label = 'Checking your matches';
    if (list.length) {
      setBusy({ kind: 'match', label, done: 0, total: list.length, quiet: true });
      await matchFilms(list, async ({ done, total, films: part }) => {
        const better = Object.fromEntries(Object.entries(part).filter(([k]) => !state.current.films[k]?.manual));
        state.current.films = { ...state.current.films, ...better };
        setFilms(state.current.films);
        await save('films', state.current.films);
        setBusy({ kind: 'match', label, done, total, quiet: true });
      });
    }
    updateSettings({ matchVersion: MATCH_VERSION });
  }, [updateSettings]);

  /** Films from before the server kept as much about them get the rest, in the background. One that's
   *  been picked again meanwhile is left alone; one TMDB has dropped keeps what it had. */
  const fillIn = useCallback(async () => {
    if (((await server.current)?.facts || 1) < FACTS) return;          // the server's still the old one: next time
    const list = outdatedFilms(state.current.entries, state.current.films, FACTS);
    if (!list.length) return;
    const label = 'Adding release dates and more';
    setBusy({ kind: 'match', label, done: 0, total: list.length, quiet: true });
    const ids = new Map(list.map(f => [f.key, f.tmdb_id]));
    await matchFilms(list, async ({ done, total, films: part }) => {
      const next = { ...state.current.films };
      for (const [key, film] of Object.entries(part)) {
        const old = next[key];
        if (old?.tmdb_id === ids.get(key)) next[key] = { ...old, ...film, facts: FACTS, asked: old.asked };
      }
      state.current.films = next;
      setFilms(next);
      await save('films', next);
      setBusy({ kind: 'match', label, done, total, quiet: true });
    });
  }, []);

  // Opening the app picks up the latest watches (at most every couple of minutes), looks up any films
  // an earlier try couldn't reach the server for (it sleeps when idle, say), and once after
  // matching gets better, checks the films matched by title. Then whatever's new about films.
  const opened = useRef(false);
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    const due = settings.username && (!settings.lastSync || Date.now() - settings.lastSync > AUTO_SYNC_MINUTES * 60000);
    const stale = state.current.entries.length > 0 && (settings.matchVersion || 1) < MATCH_VERSION;
    (async () => {
      if (due) await sync(undefined, { quiet: true });
      else if (unmatchedFilms(state.current.entries, state.current.films).length) await lookUp('Loading your films', true);
      if (stale) await relook().catch(() => {});                     // tried again next time
      await fillIn().catch(() => {});
      setBusy(b => (b?.quiet ? null : b));
    })();
  }, [ready, settings.username, settings.lastSync, settings.matchVersion, sync, lookUp, relook, fillIn]);

  // Back to the app (from logging a film on Letterboxd in another tab, say): the latest watches,
  // quietly, if the last sync is a couple of minutes old and nothing else is running.
  useEffect(() => {
    if (!ready || !settings.username) return undefined;
    const back = () => {
      if (document.visibilityState !== 'visible' || busy) return;
      if (settings.lastSync && Date.now() - settings.lastSync < AUTO_SYNC_MINUTES * 60000) return;
      sync(undefined, { quiet: true });
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [ready, settings.username, settings.lastSync, busy, sync]);

  const retryUnmatched = useCallback(async () => {
    const found = Object.fromEntries(Object.entries(state.current.films).filter(([, f]) => f !== null));
    state.current.films = found;
    setFilms(found);
    try {
      const tried = await matchMissing('Trying the missing films again', { fresh: true });
      const left = Object.values(state.current.films).filter(f => f === null).length;
      setNotice(left ? { tone: 'bad', text: `TMDB still doesn't know ${left === 1 ? (tried === 1 ? 'it' : 'one of them') : `${left} of them`}. Tap a name to fix it by hand.` }
        : { tone: 'good', text: tried === 1 ? 'Found it.' : `Found all ${tried}.` });
    } catch (e) {
      setNotice({ tone: 'bad', text: e.message });
    } finally {
      setBusy(null);
    }
  }, [matchMissing]);

  /** The visitor's own pick for a film TMDB matched wrongly (or not at all), or the series it
   *  really is (then left out of the stats). Kept: never re-matched. Shared, to help others. */
  const rematch = useCallback(async (filmKey, tmdbId, media = 'movie') => {
    const found = await matchFilms([{ key: filmKey, title: '', tmdb_id: tmdbId, media }]);
    if (!found[filmKey]) throw new Error(`TMDB doesn't have that ${media === 'tv' ? 'series' : 'film'}.`);
    state.current.films = { ...state.current.films, [filmKey]: { ...found[filmKey], manual: true } };
    setFilms(state.current.films);
    await save('films', state.current.films);
    share(state.current.entries, filmKey, { tmdb_id: tmdbId, media });
    if (media === 'tv') setNotice({ tone: 'good', text: `${found[filmKey].title} is a series, so it's left out of your stats.` });
  }, []);

  /** Something TMDB doesn't know that isn't a film (an episode Letterboxd once listed): left out of
   *  the stats, as a series is. */
  const leaveOut = useCallback(async (filmKey) => {
    const title = state.current.entries.find(e => e.filmKey === filmKey)?.title || filmKey;
    state.current.films = { ...state.current.films, [filmKey]: { media: 'tv', title, manual: true } };
    setFilms(state.current.films);
    await save('films', state.current.films);
    share(state.current.entries, filmKey, 'out');
    setNotice({ tone: 'good', text: `${title} is left out of your stats. Settings can put it back.` });
  }, []);

  /** A film wrongly left out (by hand, or as others fixed it), back in: looked up by its title
   *  again, as TMDB has it from now on (`own`), and the visitor's own fix taken back. */
  const putBack = useCallback(async (filmKey) => {
    if (state.current.films[filmKey]?.manual) share(state.current.entries, filmKey, null);
    const { [filmKey]: _gone, ...rest } = state.current.films;
    state.current.films = rest;
    setFilms(rest);
    await save('films', rest);
    await keepEntries(state.current.entries.map(e => (e.filmKey === filmKey ? { ...e, own: true } : e)));
    const problem = await lookUp('Finding it again');
    setBusy(null);
    if (problem) setNotice({ tone: 'bad', text: problem });
  }, [keepEntries, lookUp]);

  const setTheatre = useCallback(async (entryId, value) => {
    await keepEntries(state.current.entries.map(e => (e.id === entryId ? { ...e, theatre: value } : e)));
  }, [keepEntries]);

  /** The visitor's say on the watches shown as cards: the picked ones were in a theatre. One that
   *  counted as a visit and isn't picked now is set to "no"; the rest are left unsaid, as a later
   *  export may have a tag for one. `tags` ({id: [tag]}) are the tags given the picked ones, kept
   *  with any they had, as an export's would be. */
  const answerTheatre = useCallback(async (picked, shown, tags = {}) => {
    const yes = new Set(picked), seen = new Set(shown);
    let added = 0, dropped = 0, tagged = 0;
    await keepEntries(state.current.entries.map(e => {
      if (!seen.has(e.id)) return e;
      const was = isTheatre(e), now = yes.has(e.id);
      if (now && !was) added++;
      if (was && !now) dropped++;
      const more = now ? unionTags(e.tags, tags[e.id]) : e.tags || [];
      if (more.length > (e.tags || []).length) tagged++;
      return { ...e, theatreAsked: true, theatre: now ? true : was ? false : e.theatre, tags: more };
    }));
    const visits = (n) => `${n} theatre ${n === 1 ? 'visit' : 'visits'}`;
    const said = added && dropped ? `${visits(added)} added, ${dropped} taken off` : added ? `${visits(added)} added` : dropped ? `${visits(dropped)} taken off` : '';
    const tagSaid = tagged ? `tags on ${tagged === 1 ? '1 film' : `${tagged} films`}` : '';
    const text = said && tagSaid ? `${said}, ${tagSaid}` : said || (tagSaid && `Saved ${tagSaid}`);
    if (text) setNotice({ tone: 'good', text: `${text}.` });
  }, [keepEntries]);
  const seenFresh = useCallback(() => setFresh([]), []);

  const forgetUsername = useCallback(() => updateSettings({ username: '', lastSync: null }), [updateSettings]);

  const wipe = useCallback(async () => {
    await clearAll();
    state.current = { entries: [], films: {} };
    setEntries([]); setFilms({}); setWatched([]);
    setSettings({ ...DEFAULT_SETTINGS, theme: settings.theme });
    await save('settings', { ...DEFAULT_SETTINGS, theme: settings.theme });
    setNotice({ tone: 'good', text: 'Everything was cleared from this browser.' });
  }, [settings.theme]);

  const value = useMemo(() => ({
    ready, fresh, seenFresh, entries, films, watched, settings, busy, notice, persistent,
    setUp, importFile, sync, retryUnmatched, rematch, leaveOut, putBack, setTheatre, answerTheatre, updateSettings, forgetUsername, wipe,
    dismissNotice: () => setNotice(null),
  }), [ready, fresh, seenFresh, entries, films, watched, settings, busy, notice, setUp, importFile, sync, retryUnmatched, rematch, leaveOut, putBack, setTheatre, answerTheatre, updateSettings, forgetUsername, wipe]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

export const useStore = () => useContext(Store);
