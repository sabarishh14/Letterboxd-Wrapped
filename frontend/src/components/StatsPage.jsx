import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, RefreshCw, Tag } from 'lucide-react';
import { BarChart, DayChart, RatingChart, TheatreYears, WeekChart, monthItems } from './Charts.jsx';
import { Calendar, Compare, Milestones, People } from './StatsMore.jsx';
import { CountUp, Poster, Reveal, Stars } from './ui.jsx';
import { ConnectForm, ExportLink, ImportButton } from './Start.jsx';
import { MONTHS_LONG, peakIndex, plural, poster, releaseLabel } from '../lib/format.js';
import { countryLabel } from '../lib/region.js';

// DailyTrack's movie stats sections, in the same order, for one year or all time, with this app's own in between.

const INITIAL = 12;

function ShowMore({ expanded, remaining, onToggle }) {
  return <button className="stats-show-more-btn" onClick={onToggle}>{expanded ? '− Show Less' : `+ Show ${remaining} More`}</button>;
}

function PosterGrid({ items, onOpen, badge, rating = true, theatre = false }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [items]);
  const shown = all ? items : items.slice(0, INITIAL);
  return (
    <>
      <div className={`stats-poster-grid ${theatre ? 'stats-theatre-grid' : ''}`}>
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
      {items.length > INITIAL && <ShowMore expanded={all} remaining={items.length - INITIAL} onToggle={() => setAll(v => !v)} />}
    </>
  );
}

function Theatre({ d, onOpen }) {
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
        <span className="stats-section-hint"><Tag size={12} style={{ verticalAlign: '-1px' }} /> From your Letterboxd tags</span>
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

function TheatreHint() {
  return (
    <Reveal>
      <div className="stats-theatre-hint">
        <span style={{ fontSize: '1.4rem' }} aria-hidden="true">🍿</span>
        <span>
          <b>Track your theatre trips.</b> Add the tag <b>"theatre"</b> or <b>"cinema"</b> when you log a film on Letterboxd and import your export,
          or mark it 🍿 here on any film.
        </span>
      </div>
    </Reveal>
  );
}

/** The films TMDB didn't know by name: look for them all again, or open one to fix it by hand. */
function Unmatched({ list, onRetry, onOpen }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, INITIAL);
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

export default function StatsPage({ stats: d, year, country, years, setYear, onPlay, onOpen, onFilter, unmatched, onRetry, hasFeedOnly, noUsername, syncing }) {
  const [hrFilter, setHrFilter] = useState('current');
  useEffect(() => setHrFilter('current'), [year]);
  const filterTo = (slice) => onFilter({ year, ...slice });
  const highest = year === 'all' ? d.highest_rated : hrFilter === 'current' ? d.highest_rated_current : d.highest_rated_older;
  const peakMonth = peakIndex(d.by_month);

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
            <Play size={18} fill="currentColor" /> Play your Wrapped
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

          {/* ─── HIGHEST RATED ─── */}
          {highest.length > 0 && (
            <Reveal>
              <div className="stats-section-header">
                <span className="stats-section-title">🏆 Highest Rated Films</span>
                {year !== 'all' && (
                  <div className="stats-section-toggles">
                    <button className={`stats-toggle-btn ${hrFilter === 'current' ? 'active' : ''}`} onClick={() => setHrFilter('current')}>{year}</button>
                    <button className={`stats-toggle-btn ${hrFilter === 'older' ? 'active' : ''}`} onClick={() => setHrFilter('older')}>Older</button>
                  </div>
                )}
              </div>
              <PosterGrid items={highest} onOpen={onOpen} />
            </Reveal>
          )}

          {Object.values(d.people).some(list => list[0]?.count > 1) && <Reveal><People people={d.people} onOpen={person => filterTo({ person })} /></Reveal>}

          {/* ─── RELEASE DAY ─── */}
          {d.first_day.length > 0 && (
            <Reveal>
              <div className="stats-section-header">
                <span className="stats-section-title">🎟️ First Day, First Show <span style={{ opacity: 0.6, fontSize: '0.85rem' }}>({d.first_day.length})</span></span>
                {country && <span className="stats-section-hint">By release dates in {countryLabel(country)}</span>}
              </div>
              <p className="stats-section-note">{d.first_day.length === 1 ? 'The film you watched the day it came out' : 'Films you watched the day they came out'}{d.first_days > 0 && `, and ${plural(d.first_days, 'more', 'more')} within three days`}.</p>
              <PosterGrid items={d.first_day} onOpen={onOpen} />
            </Reveal>
          )}

          {/* ─── THEATRE ─── */}
          {d.theatre_stats.total_visits > 0 ? <Reveal><Theatre d={d} onOpen={onOpen} /></Reveal> : <TheatreHint />}
          {year === 'all' && d.theatre_stats.total_visits > 0 && new Set(d.theatre_stats.movies.map(m => m.year)).size > 1 && (
            <Reveal><TheatreYears visits={d.theatre_stats.movies} /></Reveal>
          )}

          {/* ─── BY WEEK ─── */}
          <Reveal><WeekChart byWeek={d.by_week} year={year} onOpenWeek={week => filterTo({ week })} /></Reveal>

          {year !== 'all' && <Reveal><Calendar key={year} year={year} films={d.films_logged} watches={d.total_entries} byDate={d.by_date} theatreDays={d.theatre_days} today={d.today} onOpenDay={date => filterTo({ date })} /></Reveal>}

          {/* ─── BY YEAR (all time) ─── */}
          {year === 'all' && d.films_by_year.length > 0 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">📅 Films by Year</span></div>
              <BarChart scroll minWidth="40px" items={d.films_by_year.map(y => ({ key: y.year, label: String(y.year), count: y.count, title: `See films watched in ${y.year}` }))}
                        onOpen={item => onFilter({ year: String(item.key) })} />
            </Reveal>
          )}

          {/* ─── BY LANGUAGE ─── */}
          {d.films_by_language.length > 0 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">🌐 Films by Language</span></div>
              <BarChart scroll minWidth="48px" items={d.films_by_language.map(l => ({ key: l.language, label: l.language, count: l.count, clickable: !!l.code,
                title: l.code ? `See ${l.language} films` : 'Mixed languages' }))}
                        onOpen={item => filterTo({ language: d.films_by_language.find(l => l.language === item.key).code })} />
            </Reveal>
          )}

          {/* ─── BY COUNTRY, BY DECADE ─── */}
          {d.films_by_country.length > 0 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">🌍 Films by Country</span></div>
              <BarChart scroll minWidth="56px" items={d.films_by_country.map(c => ({ key: c.code, label: countryLabel(c.code, true), count: c.count, title: `See films from ${countryLabel(c.code)}` }))}
                        onOpen={item => filterTo({ country: item.key })} />
            </Reveal>
          )}
          {d.films_by_decade.length > 1 && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">🕰️ Films by Decade</span></div>
              <BarChart scroll minWidth="44px" items={d.films_by_decade.map(x => ({ key: x.decade, label: `${x.decade}s`, count: x.count, title: x.count ? `See films from the ${x.decade}s` : undefined }))}
                        onOpen={item => filterTo({ decade: item.key })} />
            </Reveal>
          )}

          {/* ─── BY MONTH ─── */}
          <Reveal>
            <div className="stats-section-header">
              <span className="stats-section-title">📊 By Month</span>
              {peakMonth >= 0 && <span className="stats-section-hint">Busiest: {MONTHS_LONG[peakMonth]}</span>}
            </div>
            <BarChart items={monthItems(d.by_month)} onOpen={item => filterTo({ month: item.month })} />
          </Reveal>

          {/* ─── AVERAGES ─── */}
          <Reveal>
            <div className="stats-averages">
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.films_logged} /></div><div className="stats-avg-label">Films logged</div></div>
              <span className="stats-avg-arrow">→</span>
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.avg_per_month} decimals={1} /></div><div className="stats-avg-label">Average per month</div></div>
              <span className="stats-avg-arrow">→</span>
              <div className="stats-avg-item"><div className="stats-avg-value"><CountUp value={d.avg_per_week} decimals={1} /></div><div className="stats-avg-label">Average per week</div></div>
            </div>
          </Reveal>

          {d.milestones.length > 1 && <Reveal><Milestones list={d.milestones} next={d.next_milestone} year={year} onOpen={onOpen} /></Reveal>}

          {/* ─── THE EXTREMES ─── */}
          {(d.extremes.longest || d.extremes.oldest) && (
            <Reveal>
              <div className="stats-section-header"><span className="stats-section-title">⚖️ The Extremes</span></div>
              <div className="stats-extremes-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                {[
                  { label: 'Longest Film', data: d.extremes.longest, val: d.extremes.longest && `${d.extremes.longest.runtime} mins`, icon: '⏳' },
                  { label: 'Shortest Film', data: d.extremes.shortest, val: d.extremes.shortest && `${d.extremes.shortest.runtime} mins`, icon: '⏱️' },
                  { label: 'Oldest Release', data: d.extremes.oldest, val: releaseLabel(d.extremes.oldest), icon: '🏛️' },
                  { label: 'Newest Release', data: d.extremes.newest, val: releaseLabel(d.extremes.newest), icon: '✨' },
                  { label: 'Longest Streak', data: d.longest_streak.length > 0 ? { name: d.longest_streak.start === d.longest_streak.end ? d.longest_streak.start : `${d.longest_streak.start} to ${d.longest_streak.end}` } : null,
                    val: `${d.longest_streak.length} ${d.longest_streak.length === 1 ? 'day' : 'days'}`, icon: '🔥', noClick: true },
                ].map((ext, i) => ext.data && (
                  <motion.div key={ext.label} whileHover={{ y: -3 }} onClick={() => !ext.noClick && onOpen(ext.data.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: '1rem', background: 'var(--bg2)', padding: '0.75rem', borderRadius: 12, border: '1px solid var(--border)', cursor: ext.noClick ? 'default' : 'pointer' }}>
                    <div style={{ width: 45, flexShrink: 0, borderRadius: 4, overflow: 'hidden', aspectRatio: '2/3', position: 'relative', background: 'var(--bg3)', display: 'grid', placeItems: 'center' }}>
                      {ext.data.poster_path ? <img src={poster(ext.data.poster_path, 'w92')} alt="" style={{ width: '100%' }} /> : <span style={{ fontSize: '1.4rem' }}>{ext.icon}</span>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: 'var(--text2)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 2 }}>{ext.icon} {ext.label}</div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ext.data.name}</div>
                      <div style={{ color: 'var(--accent-text)', fontSize: '0.85rem', fontWeight: 600 }}>{ext.val}</div>
                    </div>
                  </motion.div>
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
