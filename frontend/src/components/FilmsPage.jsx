import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Popcorn, Repeat, Search, X } from 'lucide-react';
import { Poster, Stars } from './ui.jsx';
import { isTheatre } from '../lib/diary.js';
import { MONTHS_LONG, WEEKDAYS_LONG, chartWeek, dayLabel, languageLabel, parseDay, starsLabel, weekLabel } from '../lib/format.js';

const PAGE = 60;

/** Every watch, filtered the way a stats chart asked (or by the visitor), newest first. */
export default function FilmsPage({ entries, films, filter, setFilter, onOpen }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [filter, q, sort]);

  const list = useMemo(() => {
    const wantYear = filter.year && filter.year !== 'all' ? Number(filter.year) : null;
    const needle = q.trim().toLowerCase();
    const out = entries.filter(e => {
      const d = parseDay(e.date);
      if (wantYear && d.getFullYear() !== wantYear) return false;
      if (filter.month && d.getMonth() + 1 !== filter.month) return false;
      if (filter.week && chartWeek(d) !== filter.week) return false;
      if (filter.weekday != null && (d.getDay() + 6) % 7 !== filter.weekday) return false;
      if (filter.rating && e.rating !== filter.rating) return false;
      if (filter.language && ((films[e.filmKey]?.language || 'unknown').toLowerCase() !== filter.language)) return false;
      if (filter.theatre && !isTheatre(e)) return false;
      if (needle && !e.title.toLowerCase().includes(needle) && !(films[e.filmKey]?.director || '').toLowerCase().includes(needle)) return false;
      return true;
    });
    const cmp = {
      new: (a, b) => (a.date < b.date ? 1 : -1),
      old: (a, b) => (a.date < b.date ? -1 : 1),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (a.date < b.date ? 1 : -1),
      runtime: (a, b) => (films[b.filmKey]?.runtime || 0) - (films[a.filmKey]?.runtime || 0),
    }[sort];
    return out.sort(cmp);
  }, [entries, films, filter, q, sort]);

  const chips = [
    filter.year && filter.year !== 'all' && ['year', filter.year],
    filter.month && ['month', MONTHS_LONG[filter.month - 1]],
    filter.week && ['week', weekLabel(filter.year, filter.week)],
    filter.weekday != null && ['weekday', `${WEEKDAYS_LONG[filter.weekday]}s`],
    filter.rating && ['rating', starsLabel(filter.rating)],
    filter.language && ['language', languageLabel(filter.language)],
    filter.theatre && ['theatre', 'In a theatre'],
  ].filter(Boolean);

  return (
    <div>
      <div className="films-toolbar">
        <label className="field">
          <Search size={16} style={{ color: 'var(--text2)' }} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search films or directors" />
        </label>
        <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort">
          <option value="new">Newest first</option>
          <option value="old">Oldest first</option>
          <option value="rating">Highest rated</option>
          <option value="runtime">Longest</option>
        </select>
        <button className={`filter-chip ${filter.theatre ? '' : 'off'}`} style={filter.theatre ? undefined : { background: 'var(--card)', color: 'var(--text3)', borderColor: 'var(--border2)' }}
                onClick={() => setFilter({ ...filter, theatre: !filter.theatre })}>
          <Popcorn size={14} /> Theatre
        </button>
        {chips.filter(([k]) => k !== 'theatre').map(([key, label]) => (
          <motion.span key={key} className="filter-chip" layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}>
            {label}
            <button aria-label={`Clear ${key}`} onClick={() => setFilter({ ...filter, [key]: key === 'year' ? 'all' : undefined })}><X size={14} /></button>
          </motion.span>
        ))}
        <span className="films-count">{list.length.toLocaleString('en-IN')} {list.length === 1 ? 'watch' : 'watches'}</span>
      </div>

      {list.length === 0 ? (
        <div className="empty">No watches match that.</div>
      ) : (
        <motion.div className="films-grid" layout>
          <AnimatePresence mode="popLayout">
            {list.slice(0, shown).map((e, i) => {
              const f = films[e.filmKey];
              return (
                <motion.button
                  key={e.id}
                  className="film-card"
                  layout
                  initial={{ opacity: 0, y: 16, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.3, delay: Math.min(i % PAGE, 20) * 0.02 }}
                  onClick={() => onOpen(e.filmKey)}
                >
                  <div className="poster">
                    <Poster path={f?.poster_path} name={e.title} />
                    <div className="badges">
                      {isTheatre(e) && <span title="In a theatre">🍿</span>}
                      {e.rewatch && <span title="Rewatch"><Repeat size={11} /></span>}
                      {e.liked && <span title="Liked"><Heart size={11} fill="#ff6b8b" color="#ff6b8b" /></span>}
                    </div>
                  </div>
                  <div className="title">{e.title}</div>
                  <div className="meta"><span>{dayLabel(e.date)}</span><Stars rating={e.rating} /></div>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
      {list.length > shown && (
        <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
          <button className="btn btn-ghost" onClick={() => setShown(s => s + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>
        </div>
      )}
    </div>
  );
}
