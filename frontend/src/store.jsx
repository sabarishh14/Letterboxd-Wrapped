/**
 * The app's state: the diary, the matched films and settings, loaded from this
 * browser's storage, and everything that changes them (import, sync, theatre
 * marks, theme, clearing).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchFeed, matchFilms, ping } from './lib/api.js';
import { clearAll, load, persistent, save } from './lib/db.js';
import { mergeWatches, unmatchedFilms } from './lib/diary.js';
import { ExportError, readExport } from './lib/letterboxdExport.js';

const Store = createContext(null);
const DEFAULT_SETTINGS = { username: '', theme: 'dt', mode: 'dark', lastSync: null };
const AUTO_SYNC_MINUTES = 30;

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

  const importFile = useCallback(async (file) => {
    setNotice(null);
    setBusy({ kind: 'read', label: 'Reading your export' });
    try {
      const { watches, watched: onlyWatched } = await readExport(await file.arrayBuffer(), file.name);
      const { entries: next, added, updated } = mergeWatches(state.current.entries, watches, 'export');
      await keepEntries(next);
      setWatched(onlyWatched);
      await save('watched', onlyWatched);
      await matchMissing('Finding your films');
      const parts = [`${added.toLocaleString('en-IN')} new watches`];
      if (updated) parts.push(`${updated} updated`);
      setNotice({ tone: 'good', text: `Imported ${parts.join(', ')}.` });
      return true;
    } catch (e) {
      setNotice({ tone: 'bad', text: e instanceof ExportError ? e.message : e.message || 'That import didn\'t work.' });
      return false;
    } finally {
      setBusy(null);
    }
  }, [keepEntries, matchMissing]);

  const sync = useCallback(async (username, { quiet = false } = {}) => {
    const name = (username ?? settings.username).trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?letterboxd\.com\//i, '').split('/')[0];
    if (!name) return false;
    setBusy({ kind: 'sync', label: `Reading @${name}'s diary`, quiet });
    if (!quiet) setNotice(null);
    try {
      const { entries: feed } = await fetchFeed(name);
      const { entries: next, added, updated } = mergeWatches(state.current.entries, feed, 'rss');
      await keepEntries(next);
      updateSettings({ username: name, lastSync: Date.now() });
      if (!quiet) await matchMissing('Finding your films');
      else matchMissing('Finding new films', true).catch(() => {}).finally(() => setBusy(null));
      if (!quiet || added) {
        setNotice({ tone: 'good', text: added ? `${added} new ${added === 1 ? 'watch' : 'watches'} from Letterboxd.`
          : updated ? `Up to date (${updated} filled in).` : 'Up to date.' });
      }
      return true;
    } catch (e) {
      if (!quiet) setNotice({ tone: 'bad', text: e.message });
      if (quiet) setBusy(null);
      return false;
    } finally {
      if (!quiet) setBusy(null);
    }
  }, [settings.username, keepEntries, matchMissing, updateSettings]);

  // Opening the app picks up the latest watches, at most every half hour.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (!ready || autoSynced.current || !settings.username) return;
    autoSynced.current = true;
    if (!settings.lastSync || Date.now() - settings.lastSync > AUTO_SYNC_MINUTES * 60000) sync(undefined, { quiet: true });
  }, [ready, settings.username, settings.lastSync, sync]);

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

  /** The visitor's own pick for a film TMDB matched wrongly (or not at all). Kept: never re-matched. */
  const rematch = useCallback(async (filmKey, tmdbId) => {
    const found = await matchFilms([{ key: filmKey, title: '', tmdb_id: tmdbId }]);
    if (!found[filmKey]) throw new Error('TMDB doesn\'t have that film.');
    state.current.films = { ...state.current.films, [filmKey]: { ...found[filmKey], manual: true } };
    setFilms(state.current.films);
    await save('films', state.current.films);
  }, []);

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
    importFile, sync, retryUnmatched, rematch, setTheatre, updateSettings, forgetUsername, wipe,
    dismissNotice: () => setNotice(null),
  }), [ready, entries, films, watched, settings, busy, notice, importFile, sync, retryUnmatched, rematch, setTheatre, updateSettings, forgetUsername, wipe]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}

export const useStore = () => useContext(Store);
