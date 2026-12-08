import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Pause, Play, RotateCcw, X } from 'lucide-react';
import { toPng } from 'html-to-image';
import FaceOff from './FaceOff.jsx';
import { Face } from './StatsMore.jsx';
import StoryBook from './StoryBook.jsx';
import { CountUp, Stars, reducedMotion } from './ui.jsx';
import popcorn from '../assets/popcorn.png';
import { MONTHS_LONG, MONTHS_SHORT, WEEKDAYS_LONG, dayLabel, languageLabel, peakIndex, plural, poster, releaseLabel } from '../lib/format.js';

// Wrapped: the year's stats as a story of full-screen slides. Each slide is
// shown only when there's something to say; the last is a card to save.
// A slide has its own time (ms), or is manual: it shows how far along it is and says when it's done.

const SLIDE_MS = 6500;
const THIN_BOOK = 10;      // films
const LIST_MS = 9000;      // a top five with a list to open: time to read it, and to tap
const PALETTES = {
  midnight: ['linear-gradient(160deg,#312e81,#6366f1 45%,#06b6d4)', 'linear-gradient(165deg,#4c1d95,#7c3aed 50%,#db2777)',
       'linear-gradient(160deg,#0c4a6e,#0891b2 50%,#22d3ee)', 'linear-gradient(160deg,#7c2d12,#ea580c 50%,#f59e0b)',
       'linear-gradient(170deg,#064e3b,#059669 55%,#84cc16)', 'linear-gradient(160deg,#1e1b4b,#4338ca 50%,#a855f7)',
       'linear-gradient(160deg,#881337,#e11d48 50%,#fb923c)', 'linear-gradient(160deg,#0f172a,#1e40af 50%,#06b6d4)'],
  lb: ['linear-gradient(160deg,#14181c,#2c3440 40%,#ff8000)', 'linear-gradient(165deg,#14181c,#0c3b1f 45%,#00e054)',
       'linear-gradient(160deg,#14181c,#123a52 45%,#40bcf4)', 'linear-gradient(160deg,#1b2026,#5a2d00 50%,#ff8000)',
       'linear-gradient(170deg,#14181c,#00592a 50%,#00e054)', 'linear-gradient(160deg,#14181c,#0e4d6e 50%,#40bcf4)',
       'linear-gradient(160deg,#2c3440,#a34f00 55%,#f07800)', 'linear-gradient(160deg,#14181c,#2c3440 50%,#445566)'],
};

const rise = (delay = 0) => ({ initial: { opacity: 0, y: 30 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.6, ease: [0.22, 1, 0.36, 1] } });
const pop = (delay = 0) => ({ initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, transition: { delay, type: 'spring', stiffness: 220, damping: 16 } });

function Img({ path, size = 'w342' }) {
  return path ? <img src={poster(path, size)} alt="" /> : <span className="ph" />;
}

/** Text as big as its box allows: a long name gets smaller instead of being cut off. */
function Fit({ children, max = 27, lines = 1 }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el) return;
      let size = max;
      const tooBig = () => {
        el.style.fontSize = `${size}px`;
        return el.scrollWidth > el.clientWidth || el.scrollHeight > lines * size * 1.1 + 2;
      };
      while (tooBig() && size > 11) size -= 1;
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [children, max, lines]);
  return <b ref={box} className="fit">{children}</b>;
}

function Bucket() {
  return (
    <motion.img className="bucket" src={popcorn} alt="" draggable={false}
      initial={{ opacity: 0, y: 70, scale: 0.5, rotate: -14 }} animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      transition={{ delay: 0.4, type: 'spring', stiffness: 210, damping: 11 }} />
  );
}

/** The films that tie with the fifth: as many names as fit in about two lines, the rest a tap away. */
function Also({ films, onMore }) {
  const names = films.map(m => m.name);
  let shown = 0, used = 0;
  while (shown < names.length && (shown === 0 || used + names[shown].length <= 62)) used += names[shown++].length + 2;
  const rest = names.length - shown;
  const stars = <Stars rating={films[0].rating} className="stars-white" />;
  if (!rest) return <p className="also">Also {stars}: <b>{names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}</b></p>;
  // Only "4 more" opens the list: a tap anywhere else moves the story, as it does all over.
  return <p className="also">Also {stars}: <b>{names.slice(0, shown).join(', ')} and <button onClick={() => onMore(films)}>{rest} more</button></b></p>;
}

/** All of them with their posters, over the paused story. */
function MoreSheet({ films, onClose }) {
  // Without preventScroll the browser scrolls the whole story up to the button, which starts below it.
  const close = useRef(null);
  useEffect(() => close.current.focus({ preventScroll: true }), []);
  return (
    <motion.div className="more-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="more-sheet" role="dialog" aria-modal="true" aria-label="Films with the same rating" onClick={e => e.stopPropagation()}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}>
        <div className="more-head">
          <span><b>Also rated</b> <Stars rating={films[0].rating} className="stars-white" /> · {films.length} films</span>
          <button ref={close} onClick={onClose} aria-label="Close list"><X size={18} /></button>
        </div>
        <div className="more-films">
          {films.map(m => <div key={m.movie_id}><Img path={m.poster_path} size="w185" /><span>{m.name}</span></div>)}
        </div>
      </motion.div>
    </motion.div>
  );
}

const KINDS = [['new', 'new'], ['old', 'old is gold'], ['again', 'rewatched']];

/** A year's films by kind: how many of each, and a bar of them. */
function Kinds({ kinds }) {
  return (
    <motion.div className="kinds" {...rise(1.5)}>
      <div className="kinds-bar">{kinds.map(([k, , n], i) => <motion.i key={k} className={k} style={{ flexGrow: n }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1.7 + i * 0.22, duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />)}</div>
      <div className="kinds-names">{kinds.map(([k, text, n]) => <span key={k}><b>{n}</b><small><i className={k} />{text}</small></span>)}</div>
    </motion.div>
  );
}

/** How a face-off ended, the winner first (an early one kept only that). None if the winner isn't one of those films any more. */
function placesIn(w, favourites, slot, kind) {
  const places = [].concat(favourites?.[slot] || []).map(key => w.reel.find(m => m.film_key === key && (!m.kind || m.kind === kind)));
  return places[0] ? places.filter(Boolean) : [];
}

/** "That's 12 more than by this time last year." */
function comparison({ now, then, before, soFar }) {
  const gap = now.films - then.films, last = soFar ? 'by this time last year' : `in ${before}`;
  return gap ? <>That's <b>{Math.abs(gap).toLocaleString('en-IN')} {gap > 0 ? 'more' : 'fewer'}</b> than {last}.</> : <>Exactly as many as {last}.</>;
}

/** Five films, best first, one row each, then any others rated the same as the fifth. */
function topSlide(id, kicker, title, { films, also }) {
  return { id, ms: also.length ? LIST_MS : SLIDE_MS, render: ({ onMore }) => (
    <>
      <motion.div className="kicker" {...rise(0.1)}>{kicker}</motion.div>
      <motion.h2 {...rise(0.25)}>{title}</motion.h2>
      {films.map((m, i) => (
        <motion.div key={m.movie_id} className="rank" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.5 + i * 0.18, type: 'spring', stiffness: 200, damping: 20 }}>
          <span className="n">{i + 1}</span><Img path={m.poster_path} size="w92" />
          <span className="t two">{m.name}</span><Stars rating={m.rating} className="stars-white" />
        </motion.div>
      ))}
      {also.length > 0 && <motion.div {...rise(1.6)}><Also films={also} onMore={onMore} /></motion.div>}
    </>
  ) };
}

function buildSlides(d, year, book) {
  const w = d.wrapped;
  const label = year === 'all' ? 'all time' : year;
  const slides = [];
  // The book is of the year's own films, not older ones watched in it, unless that'd make a very thin book.
  const fresh = w.reel.filter(m => m.kind === 'new'), own = fresh.length >= THIN_BOOK;
  const reel = own ? fresh : w.reel;
  if (book) slides.push({ id: 'book', manual: true, render: (api) => <StoryBook reel={reel} own={own} year={year} soFar={year === d.today.slice(0, 4)} {...api} /> });
  else slides.push({ id: 'intro', render: () => (
    <>
      <motion.div className="kicker" {...rise(0.1)}>Letterboxd Wrapped</motion.div>
      <motion.div className="huge" initial={{ opacity: 0, scale: 0.4, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ delay: 0.25, type: 'spring', stiffness: 160, damping: 14 }}>{year === 'all' ? '∞' : year}</motion.div>
      <motion.h2 {...rise(0.7)}>{year === 'all' ? 'Your life in film, so far.' : 'Your year in film.'}</motion.h2>
      <motion.p {...rise(1.1)}>Let's look back. Tap to skip ahead.</motion.p>
    </>
  ) });

  const days = Math.floor(d.total_minutes / 1440);
  const kinds = w.kinds ? KINDS.map(([k, text]) => [k, text, w.kinds[k]]).filter(([, , n]) => n) : [];
  slides.push({ id: 'count', ms: kinds.length > 1 ? LIST_MS : SLIDE_MS, render: () => (
    <>
      <motion.div className="kicker" {...rise(0.1)}>{year === 'all' ? 'You have watched' : `In ${year} you watched`}</motion.div>
      <motion.div className="huge" {...pop(0.35)}><CountUp value={d.films_logged} duration={1600} /></motion.div>
      <motion.h2 {...rise(0.6)}>{d.films_logged === 1 ? 'film' : 'films'}</motion.h2>
      <motion.p {...rise(1.2)}>Across {d.total_entries.toLocaleString('en-IN')} diary entries and <b>{d.total_hours.toLocaleString('en-IN')} hours</b>{days >= 1 ? `: that's ${days} full ${days === 1 ? 'day' : 'days'} of film.` : '.'}</motion.p>
      {kinds.length > 1 && <Kinds kinds={kinds} />}
      {d.compare && <motion.p {...rise(kinds.length > 1 ? 2.3 : 1.7)}>{comparison(d.compare)}</motion.p>}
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

  const filmDays = Object.keys(d.by_date).length;
  const peak = peakIndex(d.by_month);
  if (peak >= 0) {
    const max = Math.max(...d.by_month, 1);
    const peakDays = Object.keys(d.by_date).filter(day => Number(day.slice(5, 7)) === peak + 1).length;
    slides.push({ id: 'month', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Your busiest month</motion.div>
        <motion.div className="big" {...pop(0.3)}>{MONTHS_LONG[peak]}</motion.div>
        <motion.p {...rise(0.6)}>{plural(d.by_month[peak], 'watch', 'watches')} on {plural(peakDays, 'day', 'days')}{year === 'all' ? ', across the years' : ''}.</motion.p>
        <div className="bars">
          {d.by_month.map((n, i) => (
            <motion.div key={i} className={i === peak ? 'peak' : ''} style={{ height: `${Math.max(4, (n / max) * 100)}%` }}
              initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.8 + i * 0.06, type: 'spring', stiffness: 180, damping: 18 }} />
          ))}
        </div>
        <div className="bar-labels">{MONTHS_SHORT.map(m => <span key={m}>{m[0]}</span>)}</div>
        <motion.p {...rise(1.8)}>{year === 'all' ? 'In all' : `In ${year}`}, you watched at least one film on <b>{plural(filmDays, 'day', 'days')}</b>.</motion.p>
      </>
    ) });
  }

  // New films and older ones seen for the first time each have a top five and a favourite to choose.
  // With too few rated for either top five, or for all time, there's one for everything.
  const enough = (list) => list.films.length >= 3;
  const { top_released: released, top_older: older, top_all: top } = w;
  const faceOff = (films, slot, kind, title) => {
    if (films.length) slides.push({ id: `faceoff-${kind}`, manual: true, render: ({ favourites, onPick, ...api }) => (
      <FaceOff films={films} title={title} pick={placesIn(w, favourites, slot, kind)[0]} onPick={places => onPick(slot, places.map(m => m.film_key))} {...api} />
    ) });
  };
  if (enough(released)) slides.push(topSlide('released', `Top ${released.films.length} of ${year}`, 'Your favourite new releases', released));
  if (!enough(released) && !enough(older) && enough(top)) slides.push(topSlide('favourites', `Your top ${top.films.length}`, 'The ones you loved most', top));
  faceOff(w.contenders, year, 'new', year === 'all' ? 'Favourite film' : `Film of ${year}`);
  if (enough(older)) slides.push(topSlide('older', 'Old is gold', 'Your favourite first watches', older));
  faceOff(w.old_contenders, `${year}-old`, 'old', `Old gold of ${year}`);

  if (w.again.length) {
    slides.push({ id: 'again', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Back for more</motion.div>
        <motion.h2 {...rise(0.25)}>{w.kinds.again === 1 ? 'The film you went back to' : `The ${w.kinds.again} films you went back to`}</motion.h2>
        {w.again.map((m, i) => (
          <motion.div key={m.film_key} className="rank" initial={{ opacity: 0, rotateX: -90, y: -20 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} style={{ transformPerspective: 700, originY: 0 }}
            transition={{ delay: 0.5 + i * 0.17, type: 'spring', stiffness: 170, damping: 15 }}>
            <Img path={m.poster_path} size="w92" /><span className="t two">{m.name}</span><b>{m.times}{m.at_least ? '+' : ''} times</b>
          </motion.div>
        ))}
      </>
    ) });
  }

  // Once doesn't make someone your director.
  const directors = w.top_directors.filter(x => x.count >= 2).slice(0, 3);
  const genres = w.top_genres.slice(0, 3);
  if (directors.length > 0 || genres.length > 0) {
    const ranks = (rows, delay) => rows.map((x, i) => (
      <motion.div key={x.name} className="rank" {...rise(delay + i * 0.15)}>
        <span className="n">{i + 1}</span><span className="t">{x.name}</span><b>{x.count}{x.unit}</b>
      </motion.div>
    ));
    slides.push({ id: 'director', render: () => (
      <div className="lists">
        {directors.length > 0 && (
          <>
            <motion.div className="kicker" {...rise(0.1)}>{directors.length > 1 ? 'Your directors' : 'Your director'}</motion.div>
            <motion.p {...rise(0.2)}>The ones you watched most{year === 'all' ? '' : ` in ${year}`}.</motion.p>
            {ranks(directors.map(x => ({ ...x, unit: directors.some(y => y.count !== y.films) ? ' watches' : ' films' })), 0.35)}
          </>
        )}
        {genres.length > 0 && (
          <>
            <motion.div className="kicker" {...rise(1)}>Your genres</motion.div>
            {ranks(genres, 1.2)}
          </>
        )}
      </div>
    ) });
  }

  const often = (p, text) => (p.count === p.films ? `${text} ${p.films} of your films` : `${p.count} watches of ${plural(p.films, 'film', 'films')}`);
  const [actor, composer] = [d.people.leads[0], d.people.composers[0]].map(p => (p?.count > 1 ? p : null));
  if (actor || composer) {
    const who = (person, text, delay) => (
      <motion.div className="who" {...rise(delay)}>
        <Face person={person} /><span><Fit max={26} lines={2}>{person.name}</Fit><span>{text}</span></span>
      </motion.div>
    );
    slides.push({ id: 'people', render: () => (
      <>
        {actor && <><motion.div className="kicker" {...rise(0.1)}>Most watched actor</motion.div>{who(actor, often(actor, 'in'), 0.3)}</>}
        {composer && <><motion.div className="kicker" {...rise(1)} style={actor && { marginTop: '1.2rem' }}>Most heard composer</motion.div>{who(composer, often(composer, 'music for'), 1.2)}</>}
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
      <Bucket />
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
      <Bucket />
      <motion.h2 {...rise(1.2)}>None tagged {year === 'all' ? 'yet' : `in ${year}`}.</motion.h2>
      <motion.p {...rise(1.5)}>Add the tag <b>"theatre"</b> or <b>"cinema"</b> when you log a film on Letterboxd and import your export, or mark it 🍿 here, and your trips show up next time.</motion.p>
    </>
  )) });

  const dayOne = d.first_day.length;
  if (dayOne > 0) {
    slides.push({ id: 'dayone', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>First day, first show</motion.div>
        <motion.div className="huge" {...pop(0.3)}><CountUp value={dayOne} duration={1200} /></motion.div>
        <motion.h2 {...rise(0.6)}>{dayOne === 1 ? 'film watched the day it came out' : 'films watched the day they came out'}</motion.h2>
        <div className="day-one">{d.first_day.slice(0, 5).map((m, i) => <motion.div key={m.movie_id} {...pop(0.9 + i * 0.12)}><Img path={m.poster_path} size="w185" /></motion.div>)}</div>
        {d.first_days > 0 && <motion.p {...rise(1.6)}>And {d.first_days} more within three days.</motion.p>}
      </>
    ) });
  }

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
            <motion.div key={t} className="stat" {...pop(0.5 + i * 0.15)}>{typeof v === 'number' ? <b><CountUp value={v} /></b> : <Fit>{v}</Fit>}<span>{t}</span></motion.div>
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
            <div className="rank"><Img path={longest.poster_path} size="w92" /><span className="t two">{longest.name}</span><b>{longest.runtime} min</b></div>
          </motion.div>
        )}
        {oldest && (
          <motion.div {...rise(0.8)}>
            <p style={{ opacity: 0.8 }}>Furthest back in time</p>
            <div className="rank"><Img path={oldest.poster_path} size="w92" /><span className="t two">{oldest.name}</span><b>{releaseLabel(oldest)}</b></div>
          </motion.div>
        )}
      </>
    ) });
  }

  slides.push({ id: 'summary', last: true, render: (api) => <Summary d={d} year={year} label={label} {...api} /> });
  return slides;
}

function Summary({ d, year, label, favourites: chosen, onReplay, background }) {
  const card = useRef(null);
  const best = placesIn(d.wrapped, chosen, year, 'new'), old = placesIn(d.wrapped, chosen, `${year}-old`, 'old');
  const picks = [[best[0], year === 'all' ? 'My favourite' : `Film of ${year}`], [old[0], 'Old gold']].filter(([film]) => film);
  const [saving, setSaving] = useState(false);
  const posters = d.highest_rated.filter(m => m.poster_path).slice(0, 10);
  const released = d.wrapped.top_released.films;
  // As they came in the face-off, then by rating.
  const rated = released.length ? released : d.wrapped.top_all.films;
  const favourites = [...new Map([...(best.length ? best : released.length ? [] : old), ...rated].map(m => [m.film_key, m])).values()].slice(0, 5);
  const director = d.wrapped.top_directors.find(x => x.count >= 2);
  const month = peakIndex(d.by_month);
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
        <div className={`card-head picks-${picks.length}`}>
          <div>
            <div className="card-count">{d.films_logged}</div>
            <div style={{ fontWeight: 700 }}>{d.films_logged === 1 ? 'film' : 'films'} on {plural(Object.keys(d.by_date).length, 'day', 'days')}{picks.length ? <br /> : ' · '}{d.total_hours.toLocaleString('en-IN')} hours</div>
          </div>
          {picks.map(([film, text]) => (
            <div key={text} className="card-pick">
              {film.poster_path ? <img src={poster(film.poster_path, 'w342')} alt={film.name} /> : <i>{film.name}</i>}
              <span>{text}</span>
            </div>
          ))}
        </div>
        <div className="grid2">
          <div className="stat"><Fit max={22} lines={2}>{director?.name || d.wrapped.top_genres[0]?.name || '—'}</Fit><span>{director || !d.wrapped.top_genres[0] ? 'top director' : 'top genre'}</span></div>
          <div className="stat"><Fit max={22}>{month >= 0 ? MONTHS_LONG[month] : '—'}</Fit><span>busiest month</span></div>
          <div className="stat"><Fit max={22}>{d.theatre_stats.total_visits}</Fit><span>theatre trips</span></div>
          <div className="stat"><Fit max={22}>{d.wrapped.average_rating ? `★ ${d.wrapped.average_rating.toFixed(1)}` : '—'}</Fit><span>average rating</span></div>
        </div>
        {favourites.length > 0 && (
          <div className="card-films">
            <span>{released.length ? `My favourite ${year} releases` : 'My favourites'}</span>
            <div>{favourites.map(m => (m.poster_path ? <img key={m.film_key} src={poster(m.poster_path, 'w185')} alt={m.name} /> : <i key={m.film_key}>{m.name}</i>))}</div>
          </div>
        )}
      </motion.div>
      <motion.div className="story-actions" {...rise(0.6)}>
        <button className="btn" onClick={save} disabled={saving}><Download size={16} /> {saving ? 'Saving…' : 'Save image'}</button>
        <button className="btn ghost" onClick={onReplay}><RotateCcw size={16} /> Replay</button>
      </motion.div>
    </>
  );
}

/** Whether the 3D book can be shown: not on a browser without WebGL 2, or for someone who wants less motion. */
const canShowBook = () => !reducedMotion() && typeof WebGL2RenderingContext !== 'undefined' && typeof createImageBitmap === 'function';

export default function Wrapped({ stats, year, theme, username, favourites, onPick, onClose }) {
  const slides = useMemo(() => buildSlides(stats, year, stats.wrapped.reel.length > 0 && canShowBook()), [stats, year]);
  const palette = PALETTES[theme === 'lb' ? 'lb' : 'midnight'];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);       // with the button: stays until play
  const [held, setHeld] = useState(false);           // with a finger: until it lets go
  const [more, setMore] = useState(null);
  const [own, setOwn] = useState(null);              // the time a manual slide asked for
  const [replays, setReplays] = useState(0);
  const slide = slides[index];
  const slideMs = slide.manual ? own : slide.ms || SLIDE_MS;
  const stopped = paused || held || Boolean(more);
  // Holding pauses; letting go after a hold doesn't also skip, like a story.
  const heldSince = useRef(0);
  const hold = { onPointerDown: () => { heldSince.current = Date.now(); setHeld(true); },
                 onPointerUp: () => setHeld(false), onPointerLeave: () => setHeld(false), onPointerCancel: () => setHeld(false) };
  // A slide can use a tap itself (to open the book, say).
  const takeTap = useRef(null);
  const move = (step, how) => { if (!takeTap.current?.(step, how)) go(step); };
  const tap = (step) => () => { if (Date.now() - heldSince.current < 300) move(step, 'tap'); };

  // The bars are set by hand: drawing the whole story again for each step of them would cost smoothness.
  const bars = useRef(null), elapsed = useRef(0), shown = useRef('');
  const key = `${slide.id}-${replays}`;
  const progress = useCallback((part) => {
    // A slide on its way out may still be counting.
    if (shown.current === key) bars.current.children[index].firstChild.style.transform = `scaleX(${part})`;
  }, [index, key]);
  const go = useCallback((step) => {
    // Back from the first slide starts it again.
    if (index + step < 0) setReplays(n => n + 1);
    setOwn(null);
    setIndex(Math.max(0, Math.min(slides.length - 1, index + step)));
  }, [index, slides.length]);
  const replay = () => { setIndex(0); setOwn(null); setPaused(false); };
  const run = useCallback((ms) => { elapsed.current = 0; setOwn(ms); if (!ms) progress(0); }, [progress]);

  useLayoutEffect(() => {
    elapsed.current = 0;
    shown.current = key;
    [...bars.current.children].forEach((bar, i) => { bar.firstChild.style.transform = `scaleX(${i < index || slides[i].last && i === index ? 1 : 0})`; });
  }, [index, key, slides]);

  useEffect(() => {
    if (stopped || slide.last || !slideMs) return undefined;
    let last = performance.now(), frame;
    const tick = (now) => {
      elapsed.current += Math.max(0, Math.min(100, now - last));      // not the time away in another tab
      last = now;
      if (elapsed.current >= slideMs) { go(1); return; }
      progress(elapsed.current / slideMs);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [slide, stopped, slideMs, go, progress]);

  // Ready before its slide comes up.
  useEffect(() => { new Image().src = popcorn; }, []);

  useEffect(() => {
    const key = (e) => {
      if (more) {
        if (e.key === 'Escape') setMore(null);
        return;
      }
      // Space presses a button that has the focus.
      if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest?.('.slide button'))) move(1, 'key');
      else if (e.key === 'ArrowLeft') move(-1, 'key');
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, onClose, more]);

  return (
    <motion.div className="wrapped" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="story" initial={{ scale: 0.9, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 24 }}>
        <div className="story-bg" style={{ background: palette[index % palette.length] }} />
        <div className="story-bars" ref={bars}>{slides.map(s => <div key={s.id}><div /></div>)}</div>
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
          <motion.div key={key} className="slide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.3 }}>
            {slide.render({ onMore: setMore, onReplay: replay, background: palette[index % palette.length], theme, username, favourites, onPick,
              ...(slide.manual && { takeTap, stopped, progress, run, play: () => setPaused(false), onNext: () => go(1) }) })}
          </motion.div>
        </AnimatePresence>
        <AnimatePresence>{more && <MoreSheet films={more} onClose={() => setMore(null)} />}</AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
