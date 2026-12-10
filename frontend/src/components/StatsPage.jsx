import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, RefreshCw } from 'lucide-react';
import { BarChart, DayChart, RatingChart, TheatreYears, WeekChart } from './Charts.jsx';
import { Calendar, Compare, FilmDays, Milestones, People } from './StatsMore.jsx';
import { Countries } from './CountryMap.jsx';
import { Decades, Languages, Months } from './StatsTiles.jsx';
import { CountUp, Poster, Reveal, Stars } from './ui.jsx';
import { ConnectForm, ExportLink, ImportButton } from './Start.jsx';
import Dunesday from './Dunesday.jsx';
import { pollOn } from '../lib/poll.js';
import { plural, poster, releaseLabel } from '../lib/format.js';
import { countryLabel } from '../lib/region.js';

// DailyTrack's movie stats sections, in the same order, for one year or all time, with this app's own in between.

const INITIAL = 12;
// A phone shows two rows of four posters (and fewer names) before "Show more".
const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 560px)').matches;

function ShowMore({ expanded, remaining, onToggle }) {
  return <button className="stats-show-more-btn" onClick={onToggle}>{expanded ? '− Show Less' : `+ Show ${remaining} More`}</button>;
}

// "Show more" adds about this many at a time, rounded up to whole rows of however many fit across.
const MORE = 10;

function PosterGrid({ items, onOpen, badge, rating = true, theatre = false }) {
  const first = narrow() ? 8 : INITIAL;
  const [count, setCount] = useState(first);
  const [across, setAcross] = useState(4);
  const grid = useRef(null);
  useEffect(() => setCount(first), [items]);         // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const measure = () => grid.current && setAcross(getComputedStyle(grid.current).gridTemplateColumns.split(' ').length);
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, []);
  const next = Math.ceil((count + MORE) / across) * across;
  const shown = items.slice(0, count);
  const all = count >= items.length;
  return (
    <>
      <div ref={grid} className={`stats-poster-grid ${theatre ? 'stats-theatre-grid' : ''}`}>
        {shown.map((m, i) => (
          <motion.div
            key={m.movie_id + (m.log_id || '')}
            className="stats-poster-item"
            onClick={() => onOpen(m.movie_id)}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: Math.min(i, 12) * 0.035, duration: 0.35 }}
            whileHover={{ y: -4 }}
          >
            <div className="stats-poster-img-wrap">
              <Poster path={m.poster_path} name={m.name} />
              {badge && badge(m) > 1 && <span className="count-badge">{badge(m)}</span>}
              <span className="stats-poster-hover-name">{m.name}</span>
            </div>
            {rating && <div className="stats-poster-rating"><Stars rating={m.rating} className="star-filled" /></div>}
          </motion.div>
        ))}
      </div>
      {items.length > first && <ShowMore expanded={all} remaining={Math.min(next, items.length) - count} onToggle={() => setCount(all ? first : next)} />}
    </>
  );
}

/** Opens the year's watches as cards, to tap the ones seen in a theatre. "3 new": watches from
 *  Letterboxd's feed (it has no tags) nobody has said yes or no to. */
const MarkVisits = ({ count, onClick }) => (
  <button className="btn btn-ghost btn-sm mark-visits" onClick={onClick}
    title={count > 0 ? `${plural(count, 'new watch', 'new watches')} from Letterboxd came without tags. Were any in a theatre?` : 'Tap the films you saw in a theatre'}>
    🍿 Mark visits{count > 0 && <span>{count} new</span>}
  </button>
);

function Theatre({ d, onOpen, toMark, onMark }) {
  const [tag, setTag] = useState('all');
  const [allTags, setAllTags] = useState(false);
  const grouped = useMemo(() => {
    const map = {};
    d.theatre_stats.movies.filter(m => tag === 'all' || m.tags.includes(tag)).forEach(m => {
      map[m.movie_id] ||= { ...m, visits: 0 };
      map[m.movie_id].visits += 1;
    });
    return Object.values(map);
  }, [d, tag]);
  const tags = Object.entries(d.theatre_stats.supplementary_tags).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="stats-section-header" style={{ marginBottom: '0.75rem' }}>
        <span className="stats-section-title">🍿 Theatre Experiences <span style={{ opacity: 0.6, fontSize: '0.85rem' }}>({d.theatre_stats.total_visits})</span></span>
        <MarkVisits count={toMark} onClick={onMark} />
      </div>
      {tags.length > 0 && (
        <div className="stats-theatre-filters">
          <button className={`stats-theatre-pill ${tag === 'all' ? 'active' : ''}`} onClick={() => setTag('all')}>ALL <span>{d.theatre_stats.total_visits}</span></button>
          {tags.slice(0, allTags ? undefined : 6).map(([t, n]) => (
            <button key={t} className={`stats-theatre-pill ${tag === t ? 'active' : ''}`} onClick={() => setTag(t)}>{t.toUpperCase()} <span>{n}</span></button>
          ))}
          {tags.length > 6 && (
            <button className="stats-theatre-pill" onClick={() => setAllTags(v => !v)} style={{ background: 'transparent', border: '1px dashed rgba(var(--accent-rgb), 0.4)' }}>
              {allTags ? '- Show Less' : '+ Show More'}
            </button>
          )}
        </div>
      )}
      <PosterGrid items={grouped} onOpen={onOpen} badge={m => m.visits} theatre />
    </>
  );
}

function TheatreHint({ toMark, onMark }) {
  return (
    <Reveal>
      <div className="stats-theatre-hint">
        <span style={{ fontSize: '1.4rem' }} aria-hidden="true">🍿</span>
        <span>
          <b>Track your theatre trips.</b> Add the tag <b>"theatre"</b> or <b>"cinema"</b> when you log a film on Letterboxd and import your export,
          or mark it 🍿 here on any film.
        </span>
        <MarkVisits count={toMark} onClick={onMark} />
      </div>
    </Reveal>
  );
}

/** The films TMDB didn't know by name: look for them all again, or open one to fix it by hand. */
function Unmatched({ list, onRetry, onOpen }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, narrow() ? 6 : INITIAL);
  return (
    <div className="unmatched">
      <span><b>{list.length.toLocaleString('en-IN')} {list.length === 1 ? 'film has' : 'films have'} no poster or runtime yet.</b> TMDB doesn't know {list.length === 1 ? 'it' : 'them'} by name. Tap one to find it yourself, or leave it out if it isn't a film.</span>
      <button className="btn btn-ghost btn-sm" onClick={onRetry}><RefreshCw size={14} /> Look again</button>
      <div className="unmatched-list">
        {shown.map(e => <button key={e.filmKey} onClick={() => onOpen(e.filmKey)}>{e.title}{e.year && <span> {e.year}</span>}</button>)}
        {list.length > shown.length && <button onClick={() => setAll(true)}>+{list.length - shown.length} more</button>}
      </div>
    </div>
  );
}

const KINDS = [['new', 'New', 'Films that came out that year, in theatres or online'], ['old', 'Old is gold', 'Older films you saw for the first time'], ['again', 'Rewatched', 'Films you had already seen before that year']];

export default function StatsPage({ stats: d, year, country, years, setYear, onPlay, onOpen, onFilter, unmatched, onRetry, hasFeedOnly, noUsername, syncing, toMark, onMark }) {
  const [kind, setKind] = useState('new');
  useEffect(() => setKind('new'), [year]);
  const filterTo = (slice) => onFilter({ year, ...slice });
  // Only the kinds of film there are, and the first of them if there are none of the one picked.
  const kinds = year === 'all' ? [] : KINDS.filter(([k]) => d.highest_rated_by[k].length);
  const shownKind = kinds.some(([k]) => k === kind) ? kind : kinds[0]?.[0];
  const highest = shownKind ? d.highest_rated_by[shownKind] : d.highest_rated;

  return (
    <div className="stats-container">
      {/* ─── HERO ─── */}
      <div className="stats-hero">
        <AnimatePresence mode="wait">
          <motion.div key={year} className="stats-year-display"
            initial={{ opacity: 0, y: 30, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -30, filter: 'blur(8px)' }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
            {year === 'all' ? '∞' : year}
          </motion.div>
        </AnimatePresence>
        <div className="year-chips">
          {[{ value: 'all', label: 'All time' }, ...years.map(y => ({ value: String(y), label: String(y) }))].map(o => (
            <button key={o.value} className={`year-chip ${year === o.value ? 'active' : ''}`} onClick={() => setYear(o.value)}>
              {year === o.value && <motion.span layoutId="year-pill" className="chip-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span>{o.label}</span>
            </button>
          ))}
        </div>
        <div className="stats-subtitle">{year === 'all' ? 'Your all-time journey in film' : `Your ${year} year in film`}</div>
        {d.films_logged > 0 && (
          <motion.button className="btn btn-primary play-btn" onClick={onPlay} whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}>
            <Play size={18} fill="currentColor" /> Play your {year === 'all' ? 'all-time' : year} TLDW
          </motion.button>
        )}
        {syncing && <div className="stats-note" style={{ marginTop: '0.75rem' }}><RefreshCw size={13} className="spin" /> {syncing.label}{syncing.total ? ` · ${syncing.done.toLocaleString('en-IN')} of ${syncing.total.toLocaleString('en-IN')}` : ''}…</div>}
      </div>

      {d.films_logged === 0 ? (
        <div className="empty">Nothing logged {year === 'all' ? 'yet' : `in ${year}`}.</div>
      ) : (
        <>
          {hasFeedOnly && (
            <Reveal className="stats-section">
              <div className="unmatched feed-only">
                <span>Your feed only brings your latest ~50 watches, without tags. <b>Import your export</b> for your whole history.</span>
                <div className="row">
                  <ExportLink button>Download export</ExportLink>
                  <ImportButton />
                </div>
              </div>
            </Reveal>
          )}

          {noUsername && (
            <Reveal className="stats-section">
              <div className="unmatched connect-now">
                <span><b>Add your Letterboxd username</b> so your new watches come in automatically.</span>
                <ConnectForm />
              </div>
            </Reveal>
          )}

          {unmatched.length > 0 && <Reveal className="stats-section"><Unmatched list={unmatched} onRetry={onRetry} onOpen={onOpen} /></Reveal>}

          {/* ─── SUMMARY COUNTERS ─── */}
          <div className="stats-counters">
            {[
              ['Films Watched', d.films_logged, 0],
              ['Likes', d.total_likes, 0],
              ['Hours', d.total_hours, Number.isInteger(d.total_hours) ? 0 : 1],
              ...(d.theatre_stats.total_visits > 0 ? [['Theatre Visits', d.theatre_stats.total_visits, 0]] : []),
            ].map(([label, value, dec], i) => (
              <motion.div key={label} className="stats-counter-card"
                initial={{ opacity: 0, y: 20, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.08 * i, type: 'spring', stiffness: 260, damping: 22 }}>
                <div className="stats-counter-value"><CountUp value={value} decimals={dec} /></div>
                <div className="stats-counter-label">{label}</div>
              </motion.div>
            ))}
          </div>

          {d.compare && <Reveal><Compare compare={d.compare} /></Reveal>}

          {pollOn() && <Reveal><Dunesday /></Reveal>}

          {/* ─── HIGHEST RATED ─── */}
          {highest.length > 0 && (
            <Reveal>
              <div className="stats-section-header">
                <span className="stats-section-title">🏆 Highest Rated Films</span>
                {kinds.length > 0 && (
                  <div className="stats-section-toggles">
                    {kinds.map(([k, label, hint]) => <button key={k} className={`stats-toggle-btn ${k === shownKind ? 'active' : ''}`} title={hint} aria-pressed={k === shownKind} onClick={() => setKind(k)}>{label}</button>)}
                  </div>
                )}
              </div>
              <PosterGrid items={highest} onOpen={onOpen} />
            </Reveal>
          )}

          {Object.values(d.people).some(list => list[0]?.count > 1) && <Reveal><People people={d.people} onOpen={person => filterTo({ [person.job]: person.name })} /></Reveal>}

          {/* ─── RELEASE DAY ─── */}
          {d.first_day.length > 0 && (
            <Reveal>
              <div className="stats-section-header">
                <span className="stats-section-title">🎟️ First Day, First Show <span style={{ opacity: 0.6, fontSize: '0.85rem' }}>({d.first_day.length})</span></span>
                {country && <span className="stats-section-hint">By release dates in {countryLabel(country)}</span>}
              </div>
              <p className="stats-section-note">{d.first_day.length === 1 ? 'The film you watched the day it came out or premiered' : 'Films you watched the day they came out or premiered'}{d.first_days > 0 && `, and ${plural(d.first_days, 'more', 'more')} within three days`}.</p>
              <PosterGrid items={d.first_day} onOpen={onOpen} />
            </Reveal>
          )}

          {/* ─── THEATRE ─── */}
          {d.theatre_stats.total_visits > 0 ? <Reveal><Theatre d={d} onOpen={onOpen} toMark={toMark} onMark={onMark} /></Reveal> : <TheatreHint toMark={toMark} onMark={onMark} />}
          {year === 'all' && d.theatre_stats.total_visits > 0 && new Set(d.theatre_stats.movies.map(m => m.year)).size > 1 && (
            <Reveal><TheatreYears visits={d.theatre_stats.movies} /></Reveal>
          )}

          {/* ─── BY MONTH, AND THE AVERAGES ─── */}
          <Reveal><Months counts={d.by_month} best={d.month_best} visits={d.month_visits} onOpen={month => filterTo({ month })} /></Reveal>

          <Reveal>
            <div className="stats-averages">
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.films_logged} /></div><div className="stats-avg-label">Films logged</div></div>
              <span className="stats-avg-arrow">→</span>
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.avg_per_month} decimals={1} /></div><div className="stats-avg-label">Average per month</div></div>
              <span className="stats-avg-arrow">→</span>
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.avg_per_week} decimals={1} /></div><div className="stats-avg-label">Average per week</div></div>
            </div>
          </Reveal>

          {/* ─── BY WEEK ─── */}
          <Reveal><WeekChart byWeek={d.by_week} year={year} onOpenWeek={week => filterTo({ week })} /></Reveal>

          {year !== 'all' && <Reveal><Calendar key={year} year={year} films={d.films_logged} watches={d.total_entries} byDate={d.by_date} theatreDays={d.theatre_days} today={d.today} onOpenDay={date => filterTo({ date })} /></Reveal>}
          {year === 'all' && <Reveal><FilmDays films={d.films_logged} watches={d.total_entries} byDate={d.by_date} theatreDays={d.theatre_days} onFilter={filterTo} /></Reveal>}

          {/* ─── BY YEAR (all time) ─── */}
          {year === 'all' && d.films_by_year.length > 0 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">📅 Films by Year</span></div>
              <BarChart scroll minWidth="40px" items={d.films_by_year.map(y => ({ key: y.year, label: String(y.year), count: y.count, title: `See films watched in ${y.year}` }))}
                        onOpen={item => onFilter({ year: String(item.key) })} />
            </Reveal>
          )}

          {/* ─── LANGUAGES, COUNTRIES, DECADES ─── */}
          {d.all_languages.length > 0 && <Reveal><Languages languages={d.all_languages} onOpen={language => filterTo({ language })} /></Reveal>}
          {d.films_by_country.length > 0 && <Reveal><Countries countries={d.films_by_country} onOpen={from => filterTo({ country: from })} /></Reveal>}
          {d.films_by_decade.length > 1 && <Reveal><Decades decades={d.films_by_decade} onOpen={decade => filterTo({ decade })} /></Reveal>}

          {d.milestones.length > 1 && <Reveal><Milestones list={d.milestones} next={d.next_milestone} year={year} onOpen={onOpen} /></Reveal>}

          {/* ─── THE EXTREMES ─── */}
          {(d.extremes.longest || d.extremes.oldest) && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">⚖️ The Extremes</span></div>
              <div className="milestones extremes">
                {[
                  { label: 'Longest Film', data: d.extremes.longest, val: d.extremes.longest && `${d.extremes.longest.runtime} mins`, icon: '⏳' },
                  { label: 'Shortest Film', data: d.extremes.shortest, val: d.extremes.shortest && `${d.extremes.shortest.runtime} mins`, icon: '⏱️' },
                  { label: 'Oldest Release', data: d.extremes.oldest, val: releaseLabel(d.extremes.oldest), icon: '🏛️' },
                  { label: 'Newest Release', data: d.extremes.newest, val: releaseLabel(d.extremes.newest), icon: '✨' },
                  { label: 'Longest Streak', data: d.longest_streak.length > 0 ? { name: d.longest_streak.start === d.longest_streak.end ? d.longest_streak.start : `${d.longest_streak.start} to ${d.longest_streak.end}` } : null,
                    val: `${d.longest_streak.length} ${d.longest_streak.length === 1 ? 'day' : 'days'}`, icon: '🔥', noClick: true },
                ].map(ext => ext.data && (
                  <button key={ext.label} className={ext.noClick ? 'still' : ''} onClick={() => !ext.noClick && onOpen(ext.data.id)}>
                    {ext.data.poster_path ? <img src={poster(ext.data.poster_path, 'w92')} alt="" loading="lazy" /> : <i>{ext.icon}</i>}
                    <span><small><em>{ext.icon} </em>{ext.label}</small><b>{ext.data.name}</b><small className="val">{ext.val}</small></span>
                  </button>
                ))}
              </div>
            </Reveal>
          )}

          {/* ─── MOST REWATCHED ─── */}
          {d.most_rewatched.length > 0 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">🔁 Most Rewatched</span></div>
              <PosterGrid items={d.most_rewatched} onOpen={onOpen} badge={m => m.watch_count} rating={false} />
            </Reveal>
          )}

          {/* ─── BOTTOM GRID ─── */}
          <Reveal className="stats-bottom-grid">
            <DayChart byDay={d.by_day} onOpenDay={weekday => filterTo({ weekday })} />
            <RatingChart distribution={d.rating_distribution} onOpenRating={rating => filterTo({ rating })} />
          </Reveal>
        </>
      )}
    </div>
  );
}
