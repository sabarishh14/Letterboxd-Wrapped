/**
 * The app's state: the diary, the matched films and settings, loaded from this
 * browser's storage, and everything that changes them (import, sync, theatre
 * marks, theme, clearing).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchFeed, matchFilms, ping } from './lib/api.js';
import { clearAll, load, persistent, save } from './lib/db.js';
import { mergeWatches, titleMatched, unmatchedFilms } from './lib/diary.js';
import { ExportError, readExport } from './lib/letterboxdExport.js';

const Store = createContext(null);
const DEFAULT_SETTINGS = { username: '', theme: 'dt', mode: 'dark', lastSync: null };
const AUTO_SYNC_MINUTES = 30;
// How films are matched by title. Raised when matching gets better, so films matched the old way
// are looked up once more. 2: an exact name over the first result, Letterboxd's festival years,
// series (Obsession was a short of the same name; Adolescence a film). Not in DEFAULT_SETTINGS:
// a diary from before has none, and is checked again.
const MATCH_VERSION = 2;

export function StoreProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState([]);
  const [films, setFilms] = useState({});
  const [watched, setWatched] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(null);         // {kind, label, done, total, last}
  const [notice, setNotice] = useState(null);     // {tone, text}
  const state = useRef({ entries: [], films: {} });

  useEffect(() => {
    (async () => {
      const [e, f, w, s] = await Promise.all([load('entries', []), load('films', {}), load('watched', []), load('settings', {})]);
      state.current = { entries: e, films: f };
      setEntries(e); setFilms(f); setWatched(w);
      setSettings({ ...DEFAULT_SETTINGS, ...s });
      setReady(true);
    })();
    ping();
  }, []);

  // A notice says its piece and goes (a problem stays a little longer).
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), notice.tone === 'bad' ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme === 'lb' ? 'lb' : settings.mode === 'light' ? 'dt-light' : 'dt';
  }, [settings.theme, settings.mode]);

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

  /** Matches every film the diary names that isn't matched yet, showing progress. */
  const matchMissing = useCallback(async (label, quiet = false) => {
    const wanted = unmatchedFilms(state.current.entries, state.current.films);
    if (!wanted.length) return 0;
    setBusy({ kind: 'match', label, done: 0, total: wanted.length, quiet });
    await matchFilms(wanted, async ({ done, total, films: part, last }) => {
      state.current.films = { ...state.current.films, ...part };
      setFilms(state.current.films);
      await save('films', state.current.films);
      setBusy({ kind: 'match', label, done, total, last, quiet });
    });
    return wanted.length;
  }, []);

  /** Looks up the films still missing. A failure comes back as its message: the watches are kept either way. */
  const lookUp = useCallback(async (label, quiet = false) => {
    try {
      await matchMissing(label, quiet);
      return null;
    } catch (e) {
      return e.message;
    }
  }, [matchMissing]);

  const importFile = useCallback(async (file) => {
    setNotice(null);
    setBusy({ kind: 'read', label: 'Reading your export' });
    try {
      const { watches, watched: onlyWatched } = await readExport(await file.arrayBuffer(), file.name);
      if (!state.current.entries.length) updateSettings({ matchVersion: MATCH_VERSION });   // matched the new way from the start
      const { entries: next, added, updated } = mergeWatches(state.current.entries, watches, 'export');
      await keepEntries(next);
      setWatched(onlyWatched);
      await save('watched', onlyWatched);
      const problem = await lookUp('Finding your films');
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
  }, [keepEntries, lookUp, updateSettings]);

  const sync = useCallback(async (username, { quiet = false } = {}) => {
    const name = (username ?? settings.username).trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?letterboxd\.com\//i, '').split('/')[0];
    if (!name) return false;
    setBusy({ kind: 'sync', label: `Reading @${name}'s diary`, quiet });
    if (!quiet) setNotice(null);
    try {
      const { entries: feed } = await fetchFeed(name);
      if (!state.current.entries.length) updateSettings({ matchVersion: MATCH_VERSION });
      const { entries: next, added, updated } = mergeWatches(state.current.entries, feed, 'rss');
      await keepEntries(next);
      updateSettings({ username: name, lastSync: Date.now() });
      const problem = await lookUp(quiet ? 'Finding new films' : 'Finding your films', quiet);
      const said = added ? `${added} new ${added === 1 ? 'watch' : 'watches'} from Letterboxd`
        : updated ? `Up to date (${updated} filled in)` : 'Up to date';
      if (problem && !quiet) setNotice({ tone: 'bad', text: `${said}, but posters didn't load. ${problem}` });
      else if (!quiet || added) setNotice({ tone: 'good', text: `${said}.` });
      return true;
    } catch (e) {
      if (!quiet) setNotice({ tone: 'bad', text: e.message });
      return false;
    } finally {
      // A quiet sync clears only its own progress, never an import started meanwhile.
      setBusy(b => (quiet && !b?.quiet ? b : null));
    }
  }, [settings.username, keepEntries, lookUp, updateSettings]);

  /** Films matched by title before matching got better are looked up once more, in the
   *  background. A pick made by hand stands, even one made while this runs. */
  const relook = useCallback(async () => {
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

  // Opening the app picks up the latest watches (at most every half hour), looks up any films
  // an earlier try couldn't reach the server for (it sleeps when idle, say), and once after
  // matching gets better, checks the films matched by title.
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
      setBusy(b => (b?.quiet ? null : b));
    })();
  }, [ready, settings.username, settings.lastSync, settings.matchVersion, sync, lookUp, relook]);

  const retryUnmatched = useCallback(async () => {
    const missed = Object.fromEntries(Object.entries(state.current.films).filter(([, f]) => f !== null));
    state.current.films = missed;
    setFilms(missed);
    try {
      await matchMissing('Trying the missing films again');
    } catch (e) {
      setNotice({ tone: 'bad', text: e.message });
    } finally {
      setBusy(null);
    }
  }, [matchMissing]);

  /** The visitor's own pick for a film TMDB matched wrongly (or not at all), or the series it
   *  really is (then left out of the stats). Kept: never re-matched. */
  const rematch = useCallback(async (filmKey, tmdbId, media = 'movie') => {
    const found = await matchFilms([{ key: filmKey, title: '', tmdb_id: tmdbId, media }]);
    if (!found[filmKey]) throw new Error(`TMDB doesn't have that ${media === 'tv' ? 'series' : 'film'}.`);
    state.current.films = { ...state.current.films, [filmKey]: { ...found[filmKey], manual: true } };
    setFilms(state.current.films);
    await save('films', state.current.films);
    if (media === 'tv') setNotice({ tone: 'good', text: `${found[filmKey].title} is a series, so it's left out of your stats.` });
  }, []);

  /** A film wrongly marked as a series by hand, back in: looked up by its title again. */
  const putBack = useCallback(async (filmKey) => {
    const { [filmKey]: _gone, ...rest } = state.current.films;
    state.current.films = rest;
    setFilms(rest);
    await save('films', rest);
    const problem = await lookUp('Finding it again');
    setBusy(null);
    if (problem) setNotice({ tone: 'bad', text: problem });
  }, [lookUp]);

  const setTheatre = useCallback(async (entryId, value) => {
    await keepEntries(state.current.entries.map(e => (e.id === entryId ? { ...e, theatre: value } : e)));
  }, [keepEntries]);

  const forgetUsername = useCallback(() => updateSettings({ username: '', lastSync: null }), [updateSettings]);

  const wipe = useCallback(async () => {
    await clearAll();
    state.current = { entries: [], films: {} };
    setEntries([]); setFilms({}); setWatched([]);
    setSettings(s => ({ ...DEFAULT_SETTINGS, theme: s.theme, mode: s.mode }));
    await save('settings', { ...DEFAULT_SETTINGS, theme: settings.theme, mode: settings.mode });
    setNotice({ tone: 'good', text: 'Everything was cleared from this browser.' });
  }, [settings.theme, settings.mode]);

  const value = useMemo(() => ({
    ready, entries, films, watched, settings, busy, notice, persistent,
    importFile, sync, retryUnmatched, rematch, putBack, setTheatre, updateSettings, forgetUsername, wipe,
    dismissNotice: () => setNotice(null),
  }), [ready, entries, films, watched, settings, busy, notice, importFile, sync, retryUnmatched, rematch, putBack, setTheatre, updateSettings, forgetUsername, wipe]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

export const useStore = () => useContext(Store);
