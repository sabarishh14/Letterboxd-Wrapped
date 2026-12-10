import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, Heart, Repeat, Search, Tv, X } from 'lucide-react';
import { Poster, Stars } from './ui.jsx';
import { byTitle, isTheatre, otherTags } from '../lib/diary.js';
import { searchFilms } from '../lib/api.js';
import { useStore } from '../store.jsx';
import { TMDB_IMG, dayLabel, languageLabel, releaseLabel, runtimeLabel } from '../lib/format.js';

/** Picking the right film by hand: same-name films (two "Leo"s in 2023), one TMDB didn't find,
 *  or a series Letterboxd lists among films (picked, it's left out of the stats). */
function FixMatch({ filmKey, title, year, missing, shared, onDone, onSeries }) {
  const { rematch, leaveOut } = useStore();
  const [q, setQ] = useState(title);
  const [y, setY] = useState(year || '');
  const [results, setResults] = useState(null);
  const [state, setState] = useState('');
  const [series, setSeries] = useState(null);        // a series picked, waiting for a yes
  const find = async (e) => {
    e?.preventDefault();
    setState('searching');
    try {
      setResults((await searchFilms(q, y)).results);
      setState('');
    } catch (err) { setState(err.message); }
  };
  useEffect(() => { find(); }, []);                  // eslint-disable-line react-hooks/exhaustive-deps
  const pick = async (r) => {
    setState('saving');
    try {
      await rematch(filmKey, r.tmdb_id, r.media);
      if (r.media === 'tv') onSeries(); else onDone();
    } catch (err) { setState(err.message); }
  };
  if (series) {
    return (
      <motion.div className="fix series-confirm" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Tv size={20} />
        <p><b>{series.title}</b> is a series. Only films count here, so it'll be left out of your stats.</p>
        <div className="row">
          <button className="btn btn-primary btn-sm" onClick={() => pick(series)} disabled={state === 'saving'}>Leave it out</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSeries(null)}>Back</button>
        </div>
        {state && state !== 'saving' && <p className="small" style={{ color: 'var(--neg)' }}>{state}</p>}
      </motion.div>
    );
  }
  return (
    <motion.div className="fix" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
      <form className="fix-search" onSubmit={find}>
        <label className="field"><Search size={15} style={{ color: 'var(--text2)' }} /><input value={q} onChange={e => setQ(e.target.value)} /></label>
        <label className="field year"><input value={y} onChange={e => setY(e.target.value)} placeholder="Year" inputMode="numeric" /></label>
        <button className="btn btn-primary btn-sm" disabled={!q.trim() || state === 'searching'}>{state === 'searching' ? 'Searching…' : 'Search'}</button>
      </form>
      {state && state !== 'searching' && state !== 'saving' && <p className="small" style={{ color: 'var(--neg)' }}>{state}</p>}
      {results && (results.length ? (
        <div className="fix-results">
          {results.map(r => (
            <button key={`${r.media}${r.tmdb_id}`} className="fix-result" onClick={() => (r.media === 'tv' ? setSeries(r) : pick(r))} disabled={state === 'saving'}>
              <div className="poster">
                <Poster path={r.poster_path} name={r.title} size="w185" />
                {r.media === 'tv' && <span className="series-badge"><Tv size={11} /> Series</span>}
              </div>
              <b>{r.title}</b>
              <span className="muted small">{[r.year, r.language && languageLabel(r.language)].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      ) : <p className="muted small">Nothing by that name. Try fewer words, or no year.</p>)}
      {shared && <p className="muted small">Your pick helps the next person with this title too. Nothing about you goes with it.</p>}
      {missing && (
        <div className="fix-out">
          <span className="muted small">An episode, or something else that isn't a film?</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await leaveOut(filmKey); onSeries(); }}>Leave it out</button>
        </div>
      )}
    </motion.div>
  );
}

/** One film: its facts, and every time it was watched, with the theatre switch for each. */
export default function FilmModal({ filmKey, entries, films, onClose, onTheatre }) {
  const [fixing, setFixing] = useState(!films[filmKey]);      // not found: straight to finding it
  const film = films[filmKey];
  const watches = entries.filter(e => e.filmKey === filmKey).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!watches.length) return null;
  const first = watches[0];
  const backdrop = film?.backdrop_path ? `${TMDB_IMG}/w1280${film.backdrop_path}` : null;
  const facts = [releaseLabel(film) || first.year, film?.director && `Directed by ${film.director}`, runtimeLabel(film?.runtime),
                 film?.language && languageLabel(film.language)].filter(Boolean);
  const letterboxd = watches.find(w => w.link)?.link;

  return (
    <motion.div className="modal-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="modal" role="dialog" aria-label={first.title} onClick={e => e.stopPropagation()}
        initial={{ opacity: 0, y: 40, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="modal-hero" style={{ backgroundImage: backdrop ? `url(${backdrop})` : 'linear-gradient(135deg, rgba(var(--accent-rgb),.35), rgba(var(--accent2-rgb),.25))' }} />
        <div className="modal-head">
          <motion.div className="poster" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1 }}>
            <Poster path={film?.poster_path} name={first.title} />
          </motion.div>
          <div>
            <h2>{first.title}</h2>
            <div className="sub">{facts.join(' · ')}</div>
            {film?.genres?.length > 0 && <div className="genre-row">{film.genres.map(g => <span key={g} className="tag">{g}</span>)}</div>}
          </div>
        </div>
        <div className="modal-body">
          <h3>{watches.length === 1 ? 'Your watch' : `Your ${watches.length} watches`}</h3>
          {watches.map((w, i) => (
            <motion.div key={w.id} className="watch" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.05 }}>
              <div className="watch-top">
                <span className="date">{dayLabel(w.date)}</span>
                <Stars rating={w.rating} />
                {w.liked && <Heart size={15} fill="#ff6b8b" color="#ff6b8b" aria-label="Liked" />}
                {w.rewatch && <span className="tag"><Repeat size={11} style={{ verticalAlign: '-1px' }} /> Rewatch</span>}
                {otherTags(w).map(t => <span key={t} className="tag">{t}</span>)}
              </div>
              {w.review && <div className="review">{w.review}</div>}
              <button className="theatre-toggle" role="switch" aria-checked={isTheatre(w)} onClick={() => onTheatre(w.id, !isTheatre(w))}>
                <span>🍿 Watched in a theatre</span>
                <span className={`switch ${isTheatre(w) ? 'on' : ''}`} aria-hidden="true" />
              </button>
            </motion.div>
          ))}
          <AnimatePresence>{fixing && <FixMatch key="fix" filmKey={filmKey} title={first.title} year={first.year} missing={!film} shared={byTitle(entries, filmKey)} onDone={() => setFixing(false)} onSeries={onClose} />}</AnimatePresence>
          {film?.shared && !fixing && <p className="muted small">Matched the way other people fixed it. Not right? Pick another.</p>}
          <div className="links">
            <button className="btn btn-ghost btn-sm" onClick={() => setFixing(f => !f)}>{film ? 'Wrong film, or a series?' : 'Find it on TMDB'}</button>
            {letterboxd && <a className="btn btn-ghost btn-sm" href={letterboxd} target="_blank" rel="noopener noreferrer">Open on Letterboxd <ExternalLink size={14} /></a>}
            {film?.tmdb_id && <a className="btn btn-ghost btn-sm" href={`https://www.themoviedb.org/movie/${film.tmdb_id}`} target="_blank" rel="noopener noreferrer">TMDB <ExternalLink size={14} /></a>}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
