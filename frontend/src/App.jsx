import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from './store.jsx';
import { computeStats } from './lib/stats.js';
import { isSeries, oneFilmEach, theatreUnknown } from './lib/diary.js';
import { homeCountry } from './lib/region.js';
import { Busy, Footer, Toast, TopBar } from './components/Chrome.jsx';
import Start from './components/Start.jsx';
import StatsPage from './components/StatsPage.jsx';
import FilmsPage from './components/FilmsPage.jsx';
import FilmModal from './components/FilmModal.jsx';
import Settings from './components/Settings.jsx';
import Intro from './components/Intro.jsx';
import TheatreAsk from './components/TheatreAsk.jsx';
// The story (and its book, share pictures and face-off) is the biggest part of the app, and only
// needed once Play is tapped: it comes separately, fetched in the background once the stats show.
const loadWrapped = () => import('./components/Wrapped.jsx');
const Wrapped = lazy(loadWrapped);
import { Logo } from './components/ui.jsx';

const COUNTRY = homeCountry();

const pageMotion = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, y: -12, transition: { duration: 0.2 } },
};

export default function App() {
  const { ready, entries: all, films, settings, busy, fresh, seenFresh, setTheatre, answerTheatre, retryUnmatched, updateSettings } = useStore();
  // Series (Letterboxd lists some miniseries) are kept, but nothing counts or shows them.
  const entries = useMemo(() => oneFilmEach(all.filter(e => !isSeries(films[e.filmKey])), films), [all, films]);
  const [page, setPage] = useState('stats');
  const [year, setYear] = useState(null);
  const [filter, setFilter] = useState(null);       // the Films page's; this year until something's picked
  const [openFilm, setOpenFilm] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  // The opening: once a visit (a reload doesn't count), not for those who'd rather nothing moved.
  const [intro, setIntro] = useState(() => {
    try { return !sessionStorage.getItem('tldw-intro') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  });
  const endIntro = useCallback(() => {
    try { sessionStorage.setItem('tldw-intro', '1'); } catch { /* private mode: it plays again, that's all */ }
    setIntro(false);
  }, []);
  // Before paint, so the header's word shows the moment the flying one goes.
  useLayoutEffect(() => { document.body.classList.toggle('intro-on', intro && ready); }, [intro, ready]);

  const years = useMemo(() => [...new Set(entries.map(e => Number(e.date.slice(0, 4))))].sort((a, b) => b - a), [entries]);
  const shownYear = year && (year === 'all' || years.includes(Number(year))) ? year : years.length ? String(years[0]) : 'all';
  const latest = useMemo(() => ({ year: years.length ? String(years[0]) : 'all' }), [years]);
  const stats = useMemo(() => computeStats(entries, films, shownYear, new Date(), COUNTRY), [entries, films, shownYear]);
  // Films with no TMDB facts: not found, or not looked up yet (the server couldn't be reached).
  const unmatched = useMemo(() => [...new Map(entries.filter(e => !films[e.filmKey]).map(e => [e.filmKey, e])).values()], [entries, films]);
  const hasFeedOnly = all.length > 0 && !all.some(e => e.source === 'export');
  const hasData = all.length > 0;
  // When a sync brings in new watches: which of them were in a theatre? (Letterboxd's feed has no
  // tags.) It waits until nothing else is open. Mark visits shows the year's watches any time.
  const unknown = useMemo(() => theatreUnknown(entries), [entries]);
  const [asking, setAsking] = useState(null);       // {list, mark}
  useEffect(() => {
    if (!fresh.length || intro || asking || openFilm || settingsOpen || playing) return;
    const ids = new Set(fresh), list = unknown.filter(e => ids.has(e.id));
    seenFresh();
    if (list.length) setAsking({ list });
  }, [fresh, intro, asking, openFilm, settingsOpen, playing, unknown, seenFresh]);
  const inYear = (e) => shownYear === 'all' || e.date.startsWith(shownYear);
  const markVisits = () => setAsking(shownYear === 'all' ? { list: entries.slice(-60), mark: 'Your latest watches' }
    : { list: entries.filter(inYear), mark: `Your ${shownYear} watches` });
  // The start page's button is at its foot; the stats open from the top.
  useEffect(() => { window.scrollTo(0, 0); }, [hasData]);
  // The story's code, fetched while the browser's idle once there are stats, so Play opens at once.
  useEffect(() => {
    if (!hasData) return undefined;
    const idle = window.requestIdleCallback || ((go) => setTimeout(go, 1500));
    const id = idle(() => { loadWrapped().catch(() => {}); }, { timeout: 4000 });
    return () => (window.cancelIdleCallback || clearTimeout)(id);
  }, [hasData]);

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <motion.div animate={{ scale: [1, 1.08, 1], rotate: [0, -4, 0] }} transition={{ duration: 1.4, repeat: Infinity }}><Logo size={64} /></motion.div>
      </div>
    );
  }

  const showFilms = (f) => { setFilter(f); setPage('films'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <>
      <div className="backdrop" aria-hidden="true"><span /><span /><span /></div>
      <TopBar page={page} setPage={setPage} hasData={hasData} onSettings={() => setSettingsOpen(true)}
        onBrand={() => { if (page === 'stats') { window.scrollTo(0, 0); setIntro(true); } setPage('stats'); }} />
      <main className="page">
        <AnimatePresence mode="wait">
          {!hasData ? (
            <motion.div key="start" {...pageMotion}><Start /></motion.div>
          ) : page === 'films' ? (
            <motion.div key="films" {...pageMotion}>
              <FilmsPage entries={entries} films={films} country={COUNTRY} filter={filter || latest} setFilter={setFilter} onOpen={setOpenFilm} />
            </motion.div>
          ) : (
            <motion.div key="stats" {...pageMotion}>
              <StatsPage stats={stats} year={shownYear} country={COUNTRY} years={years} setYear={setYear} onPlay={() => setPlaying(true)}
                onOpen={setOpenFilm} onFilter={showFilms} unmatched={busy ? [] : unmatched} onRetry={retryUnmatched} hasFeedOnly={hasFeedOnly} noUsername={!settings.username}
                syncing={busy?.quiet ? busy : null} toMark={unknown.filter(inYear).length} onMark={markVisits} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      <Footer />

      <AnimatePresence>
        {openFilm && <FilmModal key="film" filmKey={openFilm} entries={entries} films={films} onClose={() => setOpenFilm(null)} onTheatre={setTheatre} />}
      </AnimatePresence>
      <AnimatePresence>
        {asking && <TheatreAsk key="theatre" entries={asking.list} mark={asking.mark} films={films} country={COUNTRY}
          onSave={(picked, shown) => { setAsking(null); answerTheatre(picked, shown); }} onClose={() => setAsking(null)} />}
      </AnimatePresence>
      <AnimatePresence>{settingsOpen && <Settings key="settings" onClose={() => setSettingsOpen(false)} />}</AnimatePresence>
      {intro && <Intro entries={entries} films={films} favourites={settings.topFour} onDone={endIntro} />}
      <AnimatePresence>
        {playing && (
          <Suspense key="wrapped" fallback={null}>
            <Wrapped stats={stats} year={shownYear} theme={settings.theme} username={settings.username}
              favourites={settings.favourites} onPick={keys => updateSettings({ favourites: { ...settings.favourites, [shownYear]: keys } })} onClose={() => setPlaying(false)} />
          </Suspense>
        )}
      </AnimatePresence>
      <Busy />
      <Toast />
    </>
  );
}
