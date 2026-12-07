import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Pause, Play, RotateCcw, X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { CountUp, Stars } from './ui.jsx';
import { MONTHS_LONG, MONTHS_SHORT, WEEKDAYS_LONG, dayLabel, languageLabel, peakIndex, poster, releaseLabel } from '../lib/format.js';

// Wrapped: the year's stats as a story of full-screen slides. Each slide is
// shown only when there's something to say; the last is a card to save.

const SLIDE_MS = 6500;
const PALETTES = {
  midnight: ['linear-gradient(160deg,#312e81,#6366f1 45%,#06b6d4)', 'linear-gradient(165deg,#4c1d95,#7c3aed 50%,#db2777)',
       'linear-gradient(160deg,#0c4a6e,#0891b2 50%,#22d3ee)', 'linear-gradient(160deg,#7c2d12,#ea580c 50%,#f59e0b)',
       'linear-gradient(170deg,#064e3b,#059669 55%,#84cc16)', 'linear-gradient(160deg,#1e1b4b,#4338ca 50%,#a855f7)',
       'linear-gradient(160deg,#881337,#e11d48 50%,#fb923c)', 'linear-gradient(160deg,#0f172a,#1e40af 50%,#06b6d4)'],
  lb: ['linear-gradient(160deg,#14181c,#2c3440 40%,#ff8000)', 'linear-gradient(165deg,#14181c,#0c3b1f 45%,#00e054)',
       'linear-gradient(160deg,#14181c,#123a52 45%,#40bcf4)', 'linear-gradient(160deg,#1b2026,#5a2d00 50%,#ff8000)',
       'linear-gradient(170deg,#14181c,#00592a 50%,#00e054)', 'linear-gradient(160deg,#14181c,#0e4d6e 50%,#40bcf4)',
       'linear-gradient(160deg,#2c3440,#ff8000 55%,#ffb366)', 'linear-gradient(160deg,#14181c,#2c3440 50%,#445566)'],
};

const rise = (delay = 0) => ({ initial: { opacity: 0, y: 30 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.6, ease: [0.22, 1, 0.36, 1] } });
const pop = (delay = 0) => ({ initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, transition: { delay, type: 'spring', stiffness: 220, damping: 16 } });

function Img({ path, size = 'w342' }) {
  return path ? <img src={poster(path, size)} alt="" /> : <span className="ph" />;
}

function Bucket({ count }) {
  const kernels = Array.from({ length: Math.min(14, Math.max(4, count)) });
  return (
    <div className="bucket">
      <svg viewBox="0 0 150 170" width="150" height="170">
        <defs><clipPath id="cup"><path d="M22 60 L128 60 L114 166 L36 166 Z" /></clipPath></defs>
        <g clipPath="url(#cup)">
          <rect x="0" y="60" width="150" height="110" fill="#fff" />
          {[0, 1, 2, 3, 4].map(i => <rect key={i} x={10 + i * 28} y="60" width="14" height="110" fill="#ef4444" />)}
        </g>
        <path d="M22 60 L128 60 L114 166 L36 166 Z" fill="none" stroke="rgba(0,0,0,.25)" strokeWidth="2" />
      </svg>
      {kernels.map((_, i) => (
        <motion.span key={i} style={{ position: 'absolute', left: 30 + ((i * 37) % 90), top: 40, width: 22, height: 22, borderRadius: '50%',
          background: 'radial-gradient(circle at 35% 35%, #fffbe6, #fde68a 70%, #f59e0b)', boxShadow: '0 2px 4px rgba(0,0,0,.2)' }}
          initial={{ y: 60, opacity: 0, scale: 0.4 }} animate={{ y: -((i * 13) % 34), opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 + i * 0.09, type: 'spring', stiffness: 380, damping: 12 }} />
      ))}
    </div>
  );
}

function buildSlides(d, year) {
  const w = d.wrapped;
  const label = year === 'all' ? 'all time' : year;
  const slides = [];
  slides.push({ id: 'intro', render: () => (
    <>
      <motion.div className="kicker" {...rise(0.1)}>Letterboxd Wrapped</motion.div>
      <motion.div className="huge" initial={{ opacity: 0, scale: 0.4, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ delay: 0.25, type: 'spring', stiffness: 160, damping: 14 }}>{year === 'all' ? '∞' : year}</motion.div>
      <motion.h2 {...rise(0.7)}>{year === 'all' ? 'Your life in film, so far.' : 'Your year in film.'}</motion.h2>
      <motion.p {...rise(1.1)}>Let's look back. Tap to skip ahead.</motion.p>
    </>
  ) });

  const days = Math.floor(d.total_minutes / 1440);
  slides.push({ id: 'count', render: () => (
    <>
      <motion.div className="kicker" {...rise(0.1)}>{year === 'all' ? 'You have watched' : `In ${year} you watched`}</motion.div>
      <motion.div className="huge" {...pop(0.35)}><CountUp value={d.films_logged} duration={1600} /></motion.div>
      <motion.h2 {...rise(0.6)}>{d.films_logged === 1 ? 'film' : 'films'}</motion.h2>
      <motion.p {...rise(1.2)}>Across {d.total_entries.toLocaleString('en-IN')} diary entries and <b><CountUp value={d.total_hours} decimals={d.total_hours % 1 ? 1 : 0} duration={1800} /> hours</b>{days >= 1 ? `: that's ${days} full ${days === 1 ? 'day' : 'days'} of film.` : '.'}</motion.p>
    </>
  ) });

  if (w.first && w.last && w.first.film_key !== w.last.film_key) {
    slides.push({ id: 'firstlast', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>{year === 'all' ? 'From your first log…' : 'It started with…'}</motion.div>
        <motion.div className="rank" {...rise(0.35)}><Img path={w.first.poster_path} size="w185" /><span className="t">{w.first.name}<br /><small style={{ opacity: 0.75 }}>{dayLabel(w.first.date)}</small></span></motion.div>
        <motion.div className="kicker" {...rise(1.1)} style={{ marginTop: '1rem' }}>{year === 'all' ? '…to your latest' : '…and ended with'}</motion.div>
        <motion.div className="rank" {...rise(1.4)}><Img path={w.last.poster_path} size="w185" /><span className="t">{w.last.name}<br /><small style={{ opacity: 0.75 }}>{dayLabel(w.last.date)}</small></span></motion.div>
      </>
    ) });
  }

  const peak = peakIndex(d.by_month);
  if (peak >= 0) {
    const max = Math.max(...d.by_month, 1);
    slides.push({ id: 'month', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Your busiest month</motion.div>
        <motion.div className="big" {...pop(0.3)}>{MONTHS_LONG[peak]}</motion.div>
        <motion.p {...rise(0.6)}>{d.by_month[peak]} films{year === 'all' ? ' across the years' : ''}.</motion.p>
        <div className="bars">
          {d.by_month.map((n, i) => (
            <motion.div key={i} className={i === peak ? 'peak' : ''} style={{ height: `${Math.max(4, (n / max) * 100)}%` }}
              initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.8 + i * 0.06, type: 'spring', stiffness: 180, damping: 18 }} />
          ))}
        </div>
        <div className="bar-labels">{MONTHS_SHORT.map(m => <span key={m}>{m[0]}</span>)}</div>
      </>
    ) });
  }

  const top = d.highest_rated.slice(0, 5);
  if (top.length >= 3) {
    slides.push({ id: 'favourites', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Your top {top.length}</motion.div>
        <motion.h2 {...rise(0.25)}>The ones you loved most</motion.h2>
        {top.map((m, i) => (
          <motion.div key={m.movie_id} className="rank" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.5 + i * 0.18, type: 'spring', stiffness: 200, damping: 20 }}>
            <span className="n">{i + 1}</span><Img path={m.poster_path} size="w92" />
            <span className="t">{m.name}</span><Stars rating={m.rating} className="stars-white" />
          </motion.div>
        ))}
      </>
    ) });
  }

  const director = w.top_directors[0];
  if (director && director.count >= 2) {
    slides.push({ id: 'director', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Your director</motion.div>
        <motion.div className="big" {...pop(0.3)} style={{ fontSize: director.name.length > 18 ? '2rem' : director.name.length > 11 ? '2.5rem' : undefined }}>{director.name}</motion.div>
        <motion.p {...rise(0.6)}>{director.count} of their films{year === 'all' ? '' : ` in ${year}`}.</motion.p>
        {w.top_genres.length > 0 && (
          <>
            <motion.div className="kicker" {...rise(1)} style={{ marginTop: '1.2rem' }}>Your genres</motion.div>
            {w.top_genres.slice(0, 3).map((g, i) => (
              <motion.div key={g.name} className="rank" {...rise(1.2 + i * 0.15)}>
                <span className="n">{i + 1}</span><span className="t">{g.name}</span><b>{g.count}</b>
              </motion.div>
            ))}
          </>
        )}
      </>
    ) });
  }

  const langs = d.films_by_language.filter(l => l.code && l.code !== 'unknown');
  if (langs.length >= 2) {
    slides.push({ id: 'languages', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Around the world</motion.div>
        <motion.div className="huge" {...pop(0.3)}>{langs.length}{d.films_by_language.some(l => !l.code) ? '+' : ''}</motion.div>
        <motion.h2 {...rise(0.6)}>languages</motion.h2>
        <div className="row" style={{ gap: '0.5rem' }}>
          {langs.slice(0, 8).map((l, i) => (
            <motion.span key={l.code} className="rank" style={{ padding: '0.45rem 0.8rem' }} {...pop(0.9 + i * 0.1)}>
              {languageLabel(l.code)} <b style={{ marginLeft: 6 }}>{l.count}</b>
            </motion.span>
          ))}
        </div>
      </>
    ) });
  }

  const trips = d.theatre_stats.total_visits;
  const topTags = Object.entries(d.theatre_stats.supplementary_tags).sort((a, b) => b[1] - a[1]).slice(0, 4);
  slides.push({ id: 'theatre', render: () => (trips > 0 ? (
    <>
      <motion.div className="kicker" {...rise(0.1)}>On the big screen</motion.div>
      <Bucket count={trips} />
      <motion.div className="huge" style={{ textAlign: 'center' }} {...pop(1.6)}><CountUp value={trips} duration={1200} /></motion.div>
      <motion.h2 style={{ textAlign: 'center' }} {...rise(1.9)}>theatre {trips === 1 ? 'trip' : 'trips'}</motion.h2>
      {topTags.length > 0 && (
        <div className="row" style={{ justifyContent: 'center' }}>
          {topTags.map(([t, n], i) => <motion.span key={t} className="rank" style={{ padding: '0.4rem 0.75rem' }} {...pop(2.2 + i * 0.1)}>{t.toUpperCase()} <b style={{ marginLeft: 6 }}>{n}</b></motion.span>)}
        </div>
      )}
    </>
  ) : (
    <>
      <motion.div className="kicker" {...rise(0.1)}>Theatre trips</motion.div>
      <Bucket count={4} />
      <motion.h2 {...rise(1.2)}>None tagged {year === 'all' ? 'yet' : `in ${year}`}.</motion.h2>
      <motion.p {...rise(1.5)}>Add the tag <b>"theatre"</b> or <b>"cinema"</b> when you log a film on Letterboxd and import your export, or mark it 🍿 here, and your trips show up next time.</motion.p>
    </>
  )) });

  const busiestDay = peakIndex(d.by_day);
  const habits = [
    busiestDay >= 0 && [`${WEEKDAYS_LONG[busiestDay]}s`, 'your favourite day to watch'],
    d.longest_streak.length > 1 && [`${d.longest_streak.length} days`, 'your longest streak'],
    w.five_stars > 0 && [w.five_stars, `five-star ${w.five_stars === 1 ? 'film' : 'films'}`],
    w.rewatches > 0 && [w.rewatches, w.rewatches === 1 ? 'rewatch' : 'rewatches'],
    w.average_rating && [`★ ${w.average_rating.toFixed(1)}`, 'your average rating'],
    d.total_likes > 0 && [d.total_likes, d.total_likes === 1 ? 'film loved' : 'films loved'],
  ].filter(Boolean).slice(0, 6);
  if (habits.length >= 2) {
    slides.push({ id: 'habits', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>How you watch</motion.div>
        <motion.h2 {...rise(0.25)}>Your habits, in numbers</motion.h2>
        <div className="grid2">
          {habits.map(([v, t], i) => (
            <motion.div key={t} className="stat" {...pop(0.5 + i * 0.15)}><b>{typeof v === 'number' ? <CountUp value={v} /> : v}</b><span>{t}</span></motion.div>
          ))}
        </div>
      </>
    ) });
  }

  const { longest, oldest } = d.extremes;
  if (longest || oldest) {
    slides.push({ id: 'extremes', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>The extremes</motion.div>
        {longest && (
          <motion.div {...rise(0.35)}>
            <p style={{ opacity: 0.8 }}>Longest sit</p>
            <div className="rank"><Img path={longest.poster_path} size="w92" /><span className="t">{longest.name}</span><b>{longest.runtime} min</b></div>
          </motion.div>
        )}
        {oldest && (
          <motion.div {...rise(0.8)}>
            <p style={{ opacity: 0.8 }}>Furthest back in time</p>
            <div className="rank"><Img path={oldest.poster_path} size="w92" /><span className="t">{oldest.name}</span><b>{releaseLabel(oldest)}</b></div>
          </motion.div>
        )}
      </>
    ) });
  }

  slides.push({ id: 'summary', last: true, render: (api) => <Summary d={d} year={year} label={label} {...api} /> });
  return slides;
}

function Summary({ d, year, label, onReplay, background }) {
  const card = useRef(null);
  const [saving, setSaving] = useState(false);
  const posters = d.highest_rated.filter(m => m.poster_path).slice(0, 10);
  const save = async () => {
    setSaving(true);
    try {
      const url = await toPng(card.current, { pixelRatio: 2, cacheBust: true });
      Object.assign(document.createElement('a'), { href: url, download: `letterboxd-wrapped-${year}.png` }).click();
    } catch {
      alert('Couldn\'t make the image in this browser. A screenshot works too!');
    }
    setSaving(false);
  };
  return (
    <>
      <motion.div ref={card} className="share-card" {...pop(0.1)} style={{ background: `linear-gradient(rgba(0,0,0,.42), rgba(0,0,0,.42)), ${background}` }}>
        <div className="collage">{posters.map(m => <img key={m.movie_id} src={poster(m.poster_path, 'w185')} alt="" />)}</div>
        <div className="kicker" style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', opacity: 0.85 }}>Letterboxd Wrapped · {label}</div>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '3.4rem', lineHeight: 1 }}>{d.films_logged}</div>
        <div style={{ fontWeight: 700, marginBottom: '0.9rem' }}>films · {d.total_hours} hours</div>
        <div className="grid2">
          <div className="stat"><b>{d.wrapped.top_directors[0]?.name || '—'}</b><span>top director</span></div>
          <div className="stat"><b>{peakIndex(d.by_month) >= 0 ? MONTHS_LONG[peakIndex(d.by_month)] : '—'}</b><span>busiest month</span></div>
          <div className="stat"><b>{d.theatre_stats.total_visits}</b><span>theatre trips</span></div>
          <div className="stat"><b>{d.wrapped.average_rating ? `★ ${d.wrapped.average_rating.toFixed(1)}` : '—'}</b><span>average rating</span></div>
        </div>
        {d.highest_rated[0] && <div style={{ marginTop: '0.9rem', fontSize: '0.9rem' }}>Favourite: <b>{d.highest_rated[0].name}</b></div>}
      </motion.div>
      <motion.div className="story-actions" {...rise(0.6)}>
        <button className="btn" onClick={save} disabled={saving}><Download size={16} /> {saving ? 'Saving…' : 'Save image'}</button>
        <button className="btn ghost" onClick={onReplay}><RotateCcw size={16} /> Replay</button>
      </motion.div>
    </>
  );
}

export default function Wrapped({ stats, year, theme, onClose }) {
  const slides = useMemo(() => buildSlides(stats, year), [stats, year]);
  const palette = PALETTES[theme === 'lb' ? 'lb' : 'midnight'];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const slide = slides[index];
  // Holding pauses; letting go after a hold doesn't also skip, like a story.
  const heldSince = useRef(0);
  const hold = { onPointerDown: () => { heldSince.current = Date.now(); setPaused(true); },
                 onPointerUp: () => setPaused(false), onPointerLeave: () => setPaused(false) };
  const tap = (step) => () => { if (Date.now() - heldSince.current < 300) go(step); };

  const go = useCallback((step) => {
    setElapsed(0);
    setIndex(i => Math.max(0, Math.min(slides.length - 1, i + step)));
  }, [slides.length]);

  useEffect(() => {
    if (paused || slide.last) return undefined;
    const started = performance.now() - elapsed;
    let frame;
    const tick = (now) => {
      const t = now - started;
      if (t >= SLIDE_MS) { go(1); return; }
      setElapsed(t);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, slide.last, go]);

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [go, onClose]);

  return (
    <motion.div className="wrapped" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="story" initial={{ scale: 0.9, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 24 }}>
        <div className="story-bg" style={{ background: palette[index % palette.length] }} />
        <div className="story-bars">
          {slides.map((s, i) => (
            <div key={s.id}><div style={{ width: i < index ? '100%' : i === index ? (slide.last ? '100%' : `${(elapsed / SLIDE_MS) * 100}%`) : '0%' }} /></div>
          ))}
        </div>
        <div className="story-top">
          <span>{year === 'all' ? 'All time' : year}</span>
          <span style={{ display: 'flex', gap: 6 }}>
            {!slide.last && <button onClick={() => setPaused(p => !p)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
            <button onClick={onClose} aria-label="Close"><X size={18} /></button>
          </span>
        </div>
        <button className="story-tap left" aria-label="Back" onClick={tap(-1)} {...hold} />
        {!slide.last && <button className="story-tap right" aria-label="Next" onClick={tap(1)} {...hold} />}
        <AnimatePresence mode="wait">
          <motion.div key={slide.id} className="slide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.3 }}>
            {slide.render({ onReplay: () => { setIndex(0); setElapsed(0); }, background: palette[index % palette.length] })}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
