import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { motion } from 'framer-motion';
import { ArrowUpDown, CalendarDays, Grid2x2, Grid3x3, Heart, ListFilter, MessageSquareText, Popcorn, Repeat, Search, SlidersHorizontal, Sparkles, Star, Ticket, X } from 'lucide-react';
import Dropdown from './Dropdown.jsx';
import Timeline from './Timeline.jsx';
import { Poster, Stars } from './ui.jsx';
import { isTheatre } from '../lib/diary.js';
import { FILTERS, RATINGS, SORTS, TOGGLES, activeFilters, activeToggles, applyFilter, choicesFor, contextOf, datesText, listsFilms, picksOf, ratedUpFrom, textOf, withDate } from '../lib/filters.js';
import { MONTHS_LONG, MONTHS_SHORT, dayLabel, plural } from '../lib/format.js';

const PAGE = 60;
const SIZE = 'films-size';       // where this browser keeps 'compact'
const remembered = () => { try { return localStorage.getItem(SIZE) === 'compact'; } catch { return false; } };
const ICONS = { newRelease: Sparkles, theatre: Popcorn, firstDay: Ticket, liked: Heart, rewatch: Repeat, review: MessageSquareText };
const VIEWS = [['films', 'Show once'], ['watches', 'Show each watch']];
const monthIndex = (iso) => Number(iso.slice(5, 7)) - 1;

/** Headings for a list in the order it was watched: months, or years when months would have a film or
 *  two each, or none. [{key: '2026-11', start: where in the list, size, label, short, year}] */
function headings(list) {
  for (const length of [7, 4]) {
    const heads = [];
    list.forEach((e, start) => {
      const key = e.date.slice(0, length);
      if (heads.at(-1)?.key === key) { heads.at(-1).size++; return; }
      const year = key.slice(0, 4), month = length === 7 ? monthIndex(e.date) : null;
      heads.push({ key, start, size: 1, year, label: month == null ? year : `${MONTHS_LONG[month]} ${year}`, short: month == null ? year : MONTHS_SHORT[month] });
    });
    if (list.length >= 3 * heads.length) return heads;
  }
  return null;
}

/** Two buttons to choose between. */
function Switch({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} aria-pressed={value === key} className={value === key ? 'active' : ''} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

/** Five stars, each in two halves: picks that rating and everything above it. */
function StarPicker({ from, onPick }) {
  const [over, setOver] = useState(null);
  const lit = over ?? from ?? 0;
  return (
    <div className="star-picker">
      <span>At least</span>
      <div onPointerLeave={() => setOver(null)}>
        {[1, 2, 3, 4, 5].map(n => (
          <span key={n} className="star">
            <Star />
            <i style={{ width: `${Math.max(0, Math.min(1, lit - n + 1)) * 100}%` }}><Star fill="currentColor" /></i>
            {[n - 0.5, n].map(r => (
              <button key={r} aria-label={`At least ${r} ${r === 1 ? 'star' : 'stars'}`} aria-pressed={from === r} onClick={() => onPick(r)}
                      onPointerEnter={e => { if (e.pointerType === 'mouse') setOver(r); }} />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

// `rise`: its place among the first cards, which come in one after the other.
const Card = memo(function Card({ e, film, times, theatre, stars, liked, byFilm, date, onOpen, rise, compact }) {
  return (
    <button className={`film-card ${rise == null ? '' : 'rise'}`} style={rise ? { animationDelay: `${rise * 20}ms` } : undefined} onClick={() => onOpen(e.filmKey)} title={compact ? e.title : undefined}>
      <div className="poster">
        <Poster path={film?.poster_path} name={e.title} size={compact ? 'w185' : 'w342'} />
        <div className="badges">
          {theatre && <span title="In a theatre">🍿</span>}
          {byFilm && times > 1 && <span title={`Watched ${times} times`}>×{times}</span>}
          {!byFilm && e.rewatch && <span title="Rewatch"><Repeat size={11} /></span>}
          {liked && <span title="Liked"><Heart size={11} fill="#ff6b8b" color="#ff6b8b" /></span>}
        </div>
      </div>
      <div className="title">{e.title}</div>
      <div className="meta"><span>{date}</span><Stars rating={stars} /></div>
    </button>
  );
});

/** One filter's dropdown. Where a film can have several (its genres, its actors), two or more picks can
 *  mean any of them or all of them together. */
function FilterDrop({ f, entries, films, filter, context, q, setFilter }) {
  const picked = picksOf(filter, f.key);
  const choices = useCallback(() => choicesFor(f.key, entries, films, filter, context, q), [f, entries, films, filter, context, q]);
  const change = (values) => setFilter({ ...filter, [f.key]: values });
  const from = f.key === 'rating' ? ratedUpFrom(picked) : null;
  return (
    <Dropdown label={f.label} picked={picked} shown={textOf(f, filter)} choices={choices} onChange={change}>
      {f.key === 'rating' && <StarPicker from={from} onPick={r => change(from === r ? [] : RATINGS.filter(x => x >= r))} />}
      {f.several && (
        <div className="dd-match">
          <Switch label="Match" options={[['any', 'Any of them'], ['all', 'All together']]} value={filter.together?.[f.key] ? 'all' : 'any'}
                  onChange={how => setFilter({ ...filter, together: { ...filter.together, [f.key]: how === 'all' } })} />
        </div>
      )}
    </Dropdown>
  );
}

/** The first or last day to show. It looks like the other filters, with the browser's own calendar behind it. */
function DayDrop({ label, value, min, max, onChange }) {
  const change = (day) => { if (!day || day >= '1900') onChange(day); };       // a year half typed is year 2 or 20
  return (
    <div className="dd dd-day">
      <div className={`dd-btn ${value ? 'active' : ''}`}>
        <span>{value ? <><small>{label}</small> {dayLabel(value)}</> : label}</span>{!value && <CalendarDays size={15} />}
        <input type="date" aria-label={`Watched ${label.toLowerCase()}`} value={value || ''} min={min} max={max} onChange={e => change(e.target.value)}
               onClick={e => { try { e.currentTarget.showPicker(); } catch { /* it opens by itself */ } }} />
        {value && <button aria-label={`Clear ${label.toLowerCase()} date`} onClick={() => onChange('')}><X size={15} /></button>}
      </div>
    </div>
  );
}

/** The whole diary, filtered the way a stats chart asked or by hand. A film seen twice is there twice
 *  as watches, or once when it's films being looked at (an actor's, a country's). */
export default function FilmsPage({ entries, films, country, filter, setFilter: applyPick, onOpen }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [compact, setCompact] = useState(remembered);
  const page = compact ? PAGE * 3 : PAGE;
  const [shown, setShown] = useState(page);
  const [more, setMore] = useState(false);
  useEffect(() => setShown(page), [filter, q, sort, page]);

  // Further down the list, the search and filters can be pulled down under the heading that stays there.
  const [pulled, setPulled] = useState(null);                            // {top: where they go, room: the height they leave, more: whether More filters was open}
  const chain = useRef(null), controls = useRef(null), pulledAt = useRef(0), settling = useRef(false);
  const month = useRef(null);                                            // the one in sight when a filter was picked
  const setFilter = (next) => { month.current = stops?.[chain.current?.at]?.key || null; applyPick(next); };
  const tuck = () => { setPulled(null); setMore(pulled.more); };
  const pull = () => {
    if (pulled) { tuck(); return; }
    pulledAt.current = window.scrollY;
    setMore(false);
    setPulled({ top: chain.current.under(), room: controls.current.offsetHeight, more });
  };
  // Goes somewhere once the list has changed, without that counting as scrolling away from the filters.
  const settle = (then) => {
    settling.current = true;
    return requestAnimationFrame(() => {
      then();
      pulledAt.current = window.scrollY;
      settling.current = false;
    });
  };
  useLayoutEffect(() => {
    const was = month.current;
    month.current = null;
    if (!pulled) return undefined;
    // After picking a filter, the same month, or the next one there is. A search, a sort or another year starts
    // from the first. A list too short to scroll is shown from the top of the page.
    const reached = (s) => { const n = Math.min(s.key.length, was.length), a = s.key.slice(0, n), b = was.slice(0, n); return sort === 'old' ? a >= b : a <= b; };
    const frame = settle(() => {
      if (chain.current) {
        const i = was && stops.some(s => s.year === was.slice(0, 4)) ? stops.findIndex(reached) : 0;
        chain.current.jump(i < 0 ? stops.length - 1 : i);
        if (chain.current.stuck()) return;
      }
      setPulled(null);
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [filter, q, sort]);
  useEffect(() => {
    if (!pulled) return undefined;
    const scrolled = () => {
      if (!settling.current && (Math.abs(window.scrollY - pulledAt.current) > 120 || !chain.current?.stuck())) tuck();
    };
    const narrow = window.matchMedia('(max-width: 760px)');
    window.addEventListener('scroll', scrolled, { passive: true });
    narrow.addEventListener('change', tuck);
    return () => { window.removeEventListener('scroll', scrolled); narrow.removeEventListener('change', tuck); };
  }, [pulled]);

  const resize = () => {
    if (chain.current?.stuck()) { const { at } = chain.current; settle(() => chain.current?.jump(at)); }     // the same month, in the new size
    setCompact(!compact);
    try { localStorage.setItem(SIZE, compact ? 'normal' : 'compact'); } catch { /* private window: just for now */ }
  };

  const context = useMemo(() => contextOf(entries, country), [entries, country]);
  const byFilm = listsFilms(filter);
  const order = SORTS.find(s => s.value === sort);
  const { list, heads, seen, watches, hours, rating } = useMemo(() => {
    const all = applyFilter(entries, films, filter, context, q).sort((a, b) => order.cmp(a, b, films));
    const seen = new Map();                                              // film → {times, theatre, rating, liked}
    const once = [];
    for (const e of all) {
      const before = seen.get(e.filmKey);
      if (!before) once.push(e);
      seen.set(e.filmKey, { times: (before?.times || 0) + 1, theatre: before?.theatre || isTheatre(e), rating: before?.rating || e.rating, liked: before?.liked || e.liked });
    }
    const list = byFilm ? once : all;
    const rated = all.filter(e => e.rating > 0);
    return {
      list, heads: order.months ? headings(list) : null, seen, watches: all.length,
      hours: Math.round(all.reduce((sum, e) => sum + (films[e.filmKey]?.runtime || 0), 0) / 60),
      rating: rated.length ? rated.reduce((sum, e) => sum + e.rating, 0) / rated.length : null,
    };
  }, [entries, films, filter, context, q, order, byFilm]);

  const picked = activeFilters(filter), on = activeToggles(filter);
  const clear = () => { setFilter({ year: 'all' }); setQ(''); };

  // Nothing this year? Say so if another year has it.
  const otherYears = list.length ? 0 : new Set(applyFilter(entries, films, filter, context, q, 'year').map(e => e.filmKey)).size;

  const drop = (f) => <FilterDrop key={f.key} {...{ f, entries, films, filter, context, q, setFilter }} />;
  const toggle = (t) => {
    const Icon = ICONS[t.key];
    return (
      <button key={t.key} className={`dd-btn ${filter[t.key] ? 'active' : ''}`} aria-pressed={!!filter[t.key]} title={t.hint} onClick={() => setFilter({ ...filter, [t.key]: !filter[t.key] })}>
        <Icon size={15} /><span>{t.text?.(filter) || t.label}</span>
      </button>
    );
  };
  const dates = datesText(filter);
  const ends = useMemo(() => entries.reduce(([a, b], { date }) => [a && a < date ? a : date, b > date ? b : date], ['', '']), [entries]);
  const day = (end, label) => <DayDrop label={label} value={filter[end]} min={(end === 'to' && filter.from) || ends[0]} max={(end === 'from' && filter.to) || ends[1]} onChange={d => setFilter(withDate(filter, end, d))} />;
  // What's picked under More filters, each with a way to take it off. With those open, only what isn't in there.
  const inPanel = picked.filter(f => f.group && !f.hidden).length + on.filter(t => t.group).length + (dates ? 1 : 0);
  const chips = [
    ...(dates && !more ? [['dates', dates, () => setFilter({ ...filter, from: null, to: null })]] : []),
    ...picked.filter(f => f.group && (f.hidden || !more)).flatMap(f => picksOf(filter, f.key).map(v => [
      `${f.key} ${v}`, (f.chip || f.text)(v, filter), () => setFilter({ ...filter, [f.key]: picksOf(filter, f.key).filter(x => x !== v) })])),
    ...on.filter(t => t.group && !more).map(t => [t.key, t.label, () => setFilter({ ...filter, [t.key]: false })]),
  ];

  const counted = (n) => (byFilm ? plural(n, 'film', 'films') : plural(n, 'watch', 'watches'));
  // Once there's enough to scroll through, the first heading is the one that stays, with the rest on its line.
  // A list that isn't by month has only that one.
  const stops = useMemo(() => {
    if (list.length < 12) return null;
    return (heads || [{ key: 'all', label: order.text, short: order.text, year: '', start: 0 }]).map(h => ({ ...h, count: h.size ? counted(h.size) : '' }));
  }, [heads, list, byFilm, order]);
  const filtered = picked.filter(f => f.key !== 'year').length + on.length + (dates ? 1 : 0);
  const tools = (
    <button className={`timeline-tools ${pulled ? 'active' : ''}`} aria-expanded={!!pulled} aria-label="Search and filters" title="Search and filters"
            onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); pull(); }}>
      {pulled ? <X size={17} /> : <ListFilter size={17} />}{!pulled && filtered > 0 && <b>{filtered}</b>}
    </button>
  );
  const starts = new Map((heads || []).slice(stops ? 1 : 0).map(h => [h.start, h]));
  const cards = list.slice(0, shown).flatMap((e, i) => {
    const { times, theatre, rating: stars, liked } = seen.get(e.filmKey), h = starts.get(i);
    const card = (
      <Card key={byFilm ? e.filmKey : e.id} e={e} film={films[e.filmKey]} times={times} theatre={byFilm ? theatre : isTheatre(e)} stars={byFilm ? stars : e.rating} liked={byFilm ? liked : e.liked} byFilm={byFilm} onOpen={onOpen}
            date={`${Number(e.date.slice(8))} ${MONTHS_SHORT[monthIndex(e.date)]}${heads ? '' : ` ’${e.date.slice(2, 4)}`}`} rise={i < PAGE ? Math.min(i, 16) : null} compact={compact} />
    );
    return h ? [<h3 key={h.key} id={`films-${h.key}`} className="films-month">{h.label}<span>{counted(h.size)}</span></h3>, card] : [card];
  });

  const reveal = (i) => {
    const need = stops[i].start + stops[i].size + page;
    if (shown < Math.min(need, list.length)) flushSync(() => setShown(need));
    return document.getElementById(`films-${stops[i].key}`);
  };

  return (
    <div>
      <div style={pulled ? { height: pulled.room } : undefined}>
        <div ref={controls} className={`films-controls ${pulled ? 'pulled' : ''}`} style={pulled ? { top: pulled.top, '--top': `${pulled.top}px` } : undefined}>
          <div className="films-toolbar">
            <label className="field">
              <Search size={16} style={{ color: 'var(--text2)' }} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search films or people" />
              {q && <button className="field-clear" onClick={() => setQ('')} aria-label="Clear search"><X size={15} /></button>}
            </label>
            <Dropdown single label="Sort by" icon={<ArrowUpDown size={15} />} picked={[sort]} shown={order.text} choices={() => SORTS} onChange={([s]) => setSort(s)} />
            <button className="dd-btn size-btn" onClick={resize} aria-pressed={compact} aria-label="Compact view" title={compact ? 'Bigger posters' : 'Smaller posters'}>{compact ? <Grid2x2 size={17} /> : <Grid3x3 size={17} />}</button>
          </div>
          <div className="films-main">
            {FILTERS.filter(f => !f.group).flatMap(f => [drop(f), ...TOGGLES.filter(t => t.beside === f.key).map(toggle)])}
            {TOGGLES.filter(t => !t.group && !t.beside).map(toggle)}
            <button className="dd-btn more-btn" onClick={() => setMore(!more)} aria-expanded={more} aria-label={more ? 'Fewer filters' : 'More filters'}>
              <SlidersHorizontal size={15} /><span>{more ? 'Fewer filters' : 'More filters'}</span>{inPanel > 0 && <b>{inPanel}</b>}
            </button>
          </div>

          {more && (
            <motion.div className="films-panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
              <div><h4>When you watched</h4><div className="films-drops">{day('from', 'From')}{day('to', 'To')}{FILTERS.filter(f => f.group === 'when' && !f.hidden).map(drop)}</div></div>
              <div><h4>The film</h4><div className="films-drops">{FILTERS.filter(f => f.group === 'film').map(drop)}</div></div>
              <div><h4>Only</h4><div className="films-toggles">{TOGGLES.filter(t => t.group).map(toggle)}</div></div>
              <div><h4>Watched twice?</h4><Switch label="Films watched twice" options={VIEWS} value={byFilm ? 'films' : 'watches'} onChange={view => setFilter({ ...filter, view })} /></div>
            </motion.div>
          )}
          {chips.length > 0 && (
            <div className="films-chips">
              {chips.map(([key, text, remove]) => <span key={key} className="filter-chip">{text}<button aria-label={`Remove ${text}`} onClick={remove}><X size={14} /></button></span>)}
            </div>
          )}

          <div className="films-about">
            <span>
              <b>{plural(seen.size, 'film', 'films')}</b>
              {watches !== seen.size && <span>{plural(watches, 'watch', 'watches')}</span>}
              {hours > 0 && <span>{plural(hours, 'hour', 'hours')}</span>}
              {rating && <span>★ {rating.toFixed(1)} avg</span>}
            </span>
            {(picked.length + on.length > 0 || dates || q) && <button onClick={clear}>Clear all</button>}
          </div>
        </div>
      </div>

      {stops && <Timeline stops={stops} reveal={reveal} tools={tools} handle={chain} />}
      {list.length === 0
        ? (
          <div className="empty">
            Nothing {picksOf(filter, 'year').length ? `in ${picksOf(filter, 'year').join(', ')} ` : ''}matches that.
            <div className="row">
              {otherYears > 0 && <button className="btn btn-primary btn-sm" onClick={() => setFilter({ ...filter, year: 'all' })}>Show {plural(otherYears, 'film', 'films')} from other years</button>}
              <button className="btn btn-ghost btn-sm" onClick={clear}>Clear filters</button>
            </div>
          </div>
        )
        : <div className={`films-grid ${compact ? 'compact' : ''} ${stops ? 'linked' : ''}`}>{cards}</div>}
      {list.length > shown && (
        <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
          <button className="btn btn-ghost" onClick={() => setShown(s => s + page)}>Show {Math.min(page, list.length - shown)} more</button>
        </div>
      )}
    </div>
  );
}
