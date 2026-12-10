import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Download, Flame, Heart, Pause, Play, Repeat2, RotateCcw, Share2, X } from 'lucide-react';
import { MiniWorld, loadWorld } from './CountryMap.jsx';
import FaceOff from './FaceOff.jsx';
import { PostCard, SIZES, StoryCard, factsOf, withPicks } from './ShareCards.jsx';
import { onPhone } from './Start.jsx';
import { Face } from './StatsMore.jsx';
import StoryBook from './StoryBook.jsx';
import { CountUp, Fit, Logo, Stars, Still, reducedMotion } from './ui.jsx';
import popcorn from '../assets/popcorn.png';
import { MONTHS_LONG, MONTHS_SHORT, WEEKDAYS_LONG, dayLabel, languageLabel, peakIndex, plural, poster, releaseLabel } from '../lib/format.js';
import { countryLabel } from '../lib/region.js';
import { lockScroll } from '../lib/scrollLock.js';
import { canCopy, copy, download, drawn, share, xPost } from '../lib/share.js';

// The story: the year's stats as full-screen slides (the app was Letterboxd Wrapped once). Each slide is
// shown only when there's something to say; the last is the year on one picture to share. Most slides can
// be shared too, as a story picture of their own (a still: the ones you play, or that are about choosing,
// can't).
// A slide has its own time (ms), or is manual: it shows how far along it is and says when it's done.

const SLIDE_MS = 6500;
const STILLS = new Set(['count', 'firstlast', 'month', 'released', 'favourites', 'older', 'again', 'director', 'people', 'languages', 'dayone', 'habits', 'extremes']);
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
          {films.map(m => <div key={m.film_key}><Img path={m.poster_path} size="w185" /><span>{m.name}</span></div>)}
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

/** How the face-off ended, the winner first (an early one kept only that). None if the winner isn't one of those films any more. */
function placesIn(w, favourites, year) {
  const places = [].concat(favourites?.[year] || []).map(key => w.reel.find(m => m.film_key === key && (!m.kind || m.kind === 'new')));
  return places[0] ? places.filter(Boolean) : [];
}

/** "That's 12 more than by this time last year." */
function comparison({ now, then, before, soFar }) {
  const gap = now.films - then.films, last = soFar ? 'by this time last year' : `in ${before}`;
  return gap ? <>That's <b>{Math.abs(gap).toLocaleString('en-IN')} {gap > 0 ? 'more' : 'fewer'}</b> than {last}.</> : <>Exactly as many as {last}.</>;
}

/**
 * Five films, best first, one row each, then any others rated the same as the fifth. With picked: in
 * the order the face-off left them (once it's been played), the winner first.
 */
function topSlide(id, kicker, title, list, picked) {
  return { id, ms: list.also.length ? LIST_MS : SLIDE_MS, render: ({ onMore, favourites }) => {
    const { films, also } = picked ? withPicks(list, picked(favourites)) : list;
    return (
      <>
        <motion.div className="kicker" {...rise(0.1)}>{kicker}</motion.div>
        <motion.h2 {...rise(0.25)}>{title}</motion.h2>
        {films.map((m, i) => (
          <motion.div key={m.film_key} className="rank" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.5 + i * 0.18, type: 'spring', stiffness: 200, damping: 20 }}>
            <span className="n">{i + 1}</span><Img path={m.poster_path} size="w92" />
            <span className="t two">{m.name}</span><Stars rating={m.rating} className="stars-white" />
          </motion.div>
        ))}
        {also.length > 0 && <motion.div {...rise(1.6)}><Also films={also} onMore={onMore} /></motion.div>}
      </>
    );
  } };
}

function buildSlides(d, year, book) {
  const w = d.wrapped;
  const slides = [];
  // The book is of the year's own films, not older ones watched in it, unless that'd make a very thin book.
  const fresh = w.reel.filter(m => m.kind === 'new'), own = fresh.length >= THIN_BOOK;
  const reel = own ? fresh : w.reel;
  if (book) slides.push({ id: 'book', manual: true, render: (api) => <StoryBook reel={reel} own={own} year={year} soFar={year === d.today.slice(0, 4)} {...api} /> });
  else slides.push({ id: 'intro', render: () => (
    <>
      <motion.div className="kicker kicker-brand" {...rise(0.1)}><Logo size={26} /> TLDW for Letterboxd</motion.div>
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

  // New films have a top five and a favourite to choose; older ones seen for the first time, a top five.
  // With too few rated for either top five, or for all time, there's one for everything.
  const enough = (list) => list.films.length >= 3;
  const { top_released: released, top_older: older, top_all: top } = w;
  // The face-off's films are among them: once it's been played, its order is theirs.
  const picked = (favourites) => placesIn(w, favourites, year);
  if (enough(released)) slides.push(topSlide('released', `Top ${released.films.length} of ${year}`, 'Your favourite new releases', released, picked));
  if (!enough(released) && !enough(older) && enough(top)) slides.push(topSlide('favourites', `Your top ${top.films.length}`, 'The ones you loved most', top, picked));
  if (w.contenders.length) {
    slides.push({ id: 'faceoff', manual: true, render: ({ favourites, onPick, ...api }) => (
      <FaceOff films={w.contenders} title={year === 'all' ? 'Favourite film' : `Film of ${year}`} pick={placesIn(w, favourites, year)[0]} onPick={places => onPick(places.map(m => m.film_key))} {...api} />
    ) });
  }
  if (enough(older)) slides.push(topSlide('older', 'Old is gold', 'Your favourite first watches', older));

  if (w.again.length) {
    slides.push({ id: 'again', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Back for more</motion.div>
        <motion.h2 {...rise(0.25)}>{w.kinds.again === 1 ? 'The film you went back to' : `The ${w.kinds.again} films you went back to`}</motion.h2>
        {w.again.map((m, i) => (
          <motion.div key={m.film_key} className="rank" initial={{ opacity: 0, rotateX: -90, y: -20 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} style={{ transformPerspective: 700, originY: 0 }}
            transition={{ delay: 0.5 + i * 0.17, type: 'spring', stiffness: 170, damping: 15 }}>
            <Img path={m.poster_path} size="w92" /><span className="t two">{m.name}</span><b>{['', 'once', 'twice'][m.times] || `${m.times} times`}</b>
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

  // The languages, and on a map, the countries the films are from.
  const langs = d.films_by_language.filter(l => l.code && l.code !== 'unknown');
  const countries = d.films_by_country.filter(c => c.code);
  if (langs.length >= 2) {
    const mapped = countries.length >= 2;
    if (mapped) loadWorld();                     // ready by the time it's on
    slides.push({ id: 'languages', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>Around the world</motion.div>
        <motion.div className="huge" {...pop(0.3)}>{langs.length}{d.films_by_language.some(l => !l.code) ? '+' : ''}</motion.div>
        <motion.h2 {...rise(0.6)}>languages</motion.h2>
        <div className="row" style={{ gap: '0.5rem' }}>
          {langs.slice(0, mapped ? 6 : 8).map((l, i) => (
            <motion.span key={l.code} className="rank" style={{ padding: '0.45rem 0.8rem' }} {...pop(0.9 + i * 0.1)}>
              {languageLabel(l.code)} <b style={{ marginLeft: 6 }}>{l.count}</b>
            </motion.span>
          ))}
        </div>
        {mapped && (
          <motion.div className="globe" {...rise(1.5)}>
            <MiniWorld countries={countries} />
            <p>From <b>{plural(countries.length, 'country', 'countries')}</b>, {countryLabel(countries[0].code)} the most.</p>
          </motion.div>
        )}
      </>
    ) });
  }

  const trips = d.theatre_stats.total_visits;
  const topTags = Object.entries(d.theatre_stats.supplementary_tags).sort((a, b) => b[1] - a[1]).slice(0, 4);
  slides.push({ id: 'theatre', still: trips > 0, render: () => (trips > 0 ? (
    <>
      <motion.div className="kicker" style={{ textAlign: 'center' }} {...rise(0.1)}>On the big screen</motion.div>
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
      <motion.div className="kicker" style={{ textAlign: 'center' }} {...rise(0.1)}>Theatre trips</motion.div>
      <Bucket />
      <motion.h2 style={{ textAlign: 'center' }} {...rise(1.2)}>None tagged {year === 'all' ? 'yet' : `in ${year}`}.</motion.h2>
      <motion.p style={{ textAlign: 'center' }} {...rise(1.5)}>Add the tag <b>"theatre"</b> or <b>"cinema"</b> when you log a film on Letterboxd and import your export, or mark it 🍿 here, and your trips show up next time.</motion.p>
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

  // Each with something to see under its number: a flat icon, or a line of its own.
  const busiestDay = peakIndex(d.by_day), average = w.average_rating;
  const habits = [
    busiestDay >= 0 && { v: `${WEEKDAYS_LONG[busiestDay]}s`, t: 'your favourite day to watch',
      art: <span className="week">{WEEKDAYS_LONG.map((day, i) => <i key={day} className={i === busiestDay ? 'on' : ''}>{day[0]}</i>)}</span> },
    d.longest_streak.length > 1 && { v: `${d.longest_streak.length} days`, t: 'your longest streak', art: <span className="glyph orange"><Flame fill="currentColor" /></span> },
    w.five_stars > 0 && { v: w.five_stars, t: `five-star ${w.five_stars === 1 ? 'film' : 'films'}`, art: <span className="gold-stars">★★★★★</span> },
    w.rewatches > 0 && { v: w.rewatches, t: w.rewatches === 1 ? 'rewatch' : 'rewatches', art: <span className="glyph green"><Repeat2 strokeWidth={2.6} /></span> },
    average && { v: Math.round(average * 10) / 10, decimals: 1, t: 'your average rating', gold: true,
      art: <span className="star-meter" style={{ '--fill': `${(average / 5) * 100}%` }}>★★★★★</span> },
    d.total_likes > 0 && { v: d.total_likes, t: d.total_likes === 1 ? 'film loved' : 'films loved', art: <span className="glyph orange"><Heart fill="currentColor" /></span> },
  ].filter(Boolean).slice(0, 6);
  if (habits.length >= 2) {
    slides.push({ id: 'habits', render: () => (
      <>
        <motion.div className="kicker" {...rise(0.1)}>How you watch</motion.div>
        <motion.h2 {...rise(0.25)}>Your habits, in numbers</motion.h2>
        <div className="grid2">
          {habits.map((h, i) => (
            <motion.div key={h.t} className={`stat${h.gold ? ' gold' : ''}`} {...pop(0.5 + i * 0.15)}>
              {typeof h.v === 'number' ? <b><CountUp value={h.v} decimals={h.decimals} /></b> : <Fit>{h.v}</Fit>}
              {h.art}
              <span>{h.t}</span>
            </motion.div>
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

  slides.push({ id: 'summary', last: true, render: (api) => <Summary d={d} year={year} {...api} /> });
  for (const slide of slides) slide.still ??= STILLS.has(slide.id);
  return slides;
}

const PASTE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘V' : 'Ctrl+V';
const SORRY = 'Couldn’t make the picture in this browser. A screenshot works too!';

/** Where a phone can share a picture to an app. */
const sharesFiles = () => {
  try {
    return onPhone && Boolean(navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }));
  } catch {
    return false;
  }
};

/** X's logo, for its button. */
const XLogo = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
);

/** The size a picture is shown at to fit its box, and where. */
function useFit(box, sizes) {
  const [room, setRoom] = useState(null);
  useLayoutEffect(() => {
    const measure = () => setRoom({ w: box.current.clientWidth, h: box.current.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [box]);
  return (format) => {
    if (!room) return { opacity: 0 };
    const { width, height } = sizes[format], scale = Math.min(room.w / width, room.h / height);
    return { width, height, left: (room.w - width * scale) / 2, top: (room.h - height * scale) / 2, transform: `scale(${scale})`, borderRadius: 10 / scale };
  };
}

/** The last slide: the year on one picture, as a post or a story, to share, save or post on X. */
function Summary({ d, year, username, favourites: chosen, onReplay }) {
  const facts = useMemo(() => factsOf(d, year, placesIn(d.wrapped, chosen, year), username), [d, year, chosen, username]);
  const [format, setFormat] = useState('post');
  const [note, setNote] = useState('');
  const cards = { post: useRef(null), story: useRef(null) };
  const pictures = useRef({});
  const box = useRef(null);
  const place = useFit(box, SIZES);
  const phone = useMemo(sharesFiles, []);
  const name = (f) => `tldw-${year}-${f}.png`;
  // Drawn while it's looked at, so a tap shares at once: a phone only shares soon after the tap.
  const pictureOf = useCallback((f) => {
    pictures.current[f] ||= drawn(cards[f].current, SIZES[f]).catch((e) => { delete pictures.current[f]; throw e; });
    return pictures.current[f];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const later = setTimeout(() => pictureOf('post').then(() => pictureOf('story')).catch(() => {}), 1200);
    return () => clearTimeout(later);
  }, [pictureOf]);

  const [films, hours, trips] = [d.films_logged, Math.round(d.total_hours), d.theatre_stats.total_visits].map(n => n.toLocaleString('en-IN'));
  const one = facts.picked && facts.top[0];
  const text = `${facts.all ? 'My life in film' : `My ${year} in film`}: ${films} films, ${hours} hours${d.theatre_stats.total_visits ? `, ${trips} theatre trips` : ''}.`
    + `${one ? ` ${facts.all ? 'Favourite' : 'Film of the year'}: ${one.name}.` : ''}`;
  const site = location.origin;

  const act = (how) => async () => {
    setNote('');
    try {
      const picture = await pictureOf(format);
      if (how === 'share') await share(picture, name(format), format === 'post' ? `${text} ${site}` : undefined);
      else if (how === 'save') download(picture, name(format));
      else if (how === 'copy') setNote(await copy(picture) ? `Copied. Paste it with ${PASTE}.` : SORRY);
      else if (how === 'x') {
        const copied = await copy(picture);
        if (!copied) download(picture, name(format));
        const tab = window.open(xPost(text, site), '_blank');
        if (tab) tab.opener = null;
        setNote(copied ? `The picture is copied: paste it into the post with ${PASTE}.` : 'The picture is saved: add it to the post.');
      }
    } catch {
      setNote(SORRY);
    }
  };

  return (
    <>
      <motion.div className="sc-tabs" role="group" aria-label="Picture" {...rise(0.1)}>
        <button aria-pressed={format === 'post'} onClick={() => { setFormat('post'); setNote(''); }}>Post</button>
        <button aria-pressed={format === 'story'} onClick={() => { setFormat('story'); setNote(''); }}>Story</button>
      </motion.div>
      <motion.div ref={box} className="sc-box" {...pop(0.15)}>
        {Object.keys(SIZES).map(f => (
          <div key={f} className={`sc-frame${f === format ? '' : ' away'}`} style={place(f)} aria-hidden={f !== format}>
            {f === 'post' ? <PostCard ref={cards.post} f={facts} /> : <StoryCard ref={cards.story} f={facts} byMonth={d.by_month} />}
          </div>
        ))}
      </motion.div>
      <p className="sc-note" aria-live="polite">{note}</p>
      <motion.div className="story-actions" {...rise(0.5)}>
        {phone ? (
          <>
            <button className="btn" onClick={act('share')}><Share2 size={16} /> Share</button>
            <button className="btn ghost" onClick={act('save')}><Download size={16} /> Save</button>
          </>
        ) : format === 'post' ? (
          <>
            <button className="btn" onClick={act('x')}><XLogo /> Post on X</button>
            <button className="btn ghost" onClick={act('save')}><Download size={16} /> Save image</button>
          </>
        ) : (
          <>
            <button className="btn" onClick={act('save')}><Download size={16} /> Save image</button>
            {canCopy() && <button className="btn ghost" onClick={act('copy')}><Copy size={16} /> Copy</button>}
          </>
        )}
        <button className="btn ghost icon" onClick={onReplay} aria-label="Replay"><RotateCcw size={16} /></button>
      </motion.div>
    </>
  );
}

/**
 * One slide as a story picture (9:16): the slide as it ends, with whose year it is above and the app's
 * name below, clear of what Instagram lays over a story at the top and the bottom.
 */
function SlideShare({ slide, props, background, year, username, onClose }) {
  const frame = useRef(null);
  const close = useRef(null);
  const [picture, setPicture] = useState(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const phone = useMemo(sharesFiles, []);
  const url = useMemo(() => picture && URL.createObjectURL(picture), [picture]);
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  useEffect(() => close.current.focus({ preventScroll: true }), []);
  useEffect(() => {
    let gone = false;
    drawn(frame.current, { width: 450, height: 800, scale: 2.4 }).then(p => !gone && setPicture(p), () => !gone && setFailed(true));
    return () => { gone = true; };
  }, []);
  const name = `tldw-${year}-${slide.id}.png`;
  const act = (how) => async () => {
    setNote('');
    try {
      if (how === 'share') await share(picture, name);
      else if (how === 'save') download(picture, name);
      else setNote(await copy(picture) ? `Copied. Paste it with ${PASTE}.` : SORRY);
    } catch {
      setNote(SORRY);
    }
  };
  return (
    <motion.div className="more-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {createPortal(
        <div ref={frame} className="share-frame" aria-hidden="true">
          <div className="story-bg" style={{ background }} />
          <div className="share-head"><span>{username ? `@${username}` : ''}</span><span>{year === 'all' ? 'All time' : year}</span></div>
          <Still.Provider value>
            <AnimatePresence initial={false}>
              <motion.div key={slide.id} className="slide">{slide.render(props)}</motion.div>
            </AnimatePresence>
          </Still.Provider>
          <div className="share-foot">
            <span className="share-brand">
              <Logo size={30} />
              <span><span className="wordmark">{['T', 'L', 'D', 'W'].map((c, i) => <span key={c} style={{ '--i': i }}>{c}</span>)}</span> for Letterboxd</span>
            </span>
            <b>{location.host}</b>
          </div>
        </div>,
        document.body,
      )}
      <motion.div className="more-sheet share-sheet" role="dialog" aria-modal="true" aria-label="Share this slide" onClick={e => e.stopPropagation()}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}>
        <div className="more-head">
          <span><b>Share this slide</b> · as a story</span>
          <button ref={close} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="share-look">
          {url ? <img src={url} alt="The slide as a picture" /> : <span>{failed ? SORRY : 'Making the picture…'}</span>}
        </div>
        <p className="sc-note" aria-live="polite">{note}</p>
        <div className="story-actions">
          {phone && <button className="btn" disabled={!picture} onClick={act('share')}><Share2 size={16} /> Share</button>}
          <button className={phone ? 'btn ghost' : 'btn'} disabled={!picture} onClick={act('save')}><Download size={16} /> {phone ? 'Save' : 'Save image'}</button>
          {!phone && canCopy() && <button className="btn ghost" disabled={!picture} onClick={act('copy')}><Copy size={16} /> Copy</button>}
        </div>
      </motion.div>
    </motion.div>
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
  const [sharing, setSharing] = useState(false);
  const [own, setOwn] = useState(null);              // the time a manual slide asked for
  const [replays, setReplays] = useState(0);
  const slide = slides[index];
  const background = palette[index % palette.length];
  const slideMs = slide.manual ? own : slide.ms || SLIDE_MS;
  const stopped = paused || held || Boolean(more) || sharing;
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
      if (more || sharing) {
        if (e.key === 'Escape') { setMore(null); setSharing(false); }
        return;
      }
      // Space presses a button that has the focus.
      if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest?.('.slide button'))) move(1, 'key');
      else if (e.key === 'ArrowLeft') move(-1, 'key');
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, onClose, more, sharing]);
  useEffect(() => lockScroll(), []);

  return (
    <motion.div className="wrapped" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="story" initial={{ scale: 0.9, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 24 }}>
        <div className="story-bg" style={{ background }} />
        <div className="story-bars" ref={bars}>{slides.map(s => <div key={s.id}><div /></div>)}</div>
        <div className="story-top">
          <span>{year === 'all' ? 'All time' : year}</span>
          <span style={{ display: 'flex', gap: 6 }}>
            {slide.still && <button onClick={() => setSharing(true)} aria-label="Share this slide"><Share2 size={16} /></button>}
            {!slide.last && <button onClick={() => setPaused(p => !p)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
            <button onClick={onClose} aria-label="Close"><X size={18} /></button>
          </span>
        </div>
        <button className="story-tap left" aria-label="Back" onClick={tap(-1)} {...hold} />
        {!slide.last && <button className="story-tap right" aria-label="Next" onClick={tap(1)} {...hold} />}
        <AnimatePresence mode="wait">
          <motion.div key={key} className="slide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.3 }}>
            {slide.render({ onMore: setMore, onReplay: replay, background, theme, username, favourites, onPick,
              ...(slide.manual && { takeTap, stopped, progress, run, play: () => setPaused(false), onNext: () => go(1) }) })}
          </motion.div>
        </AnimatePresence>
        <AnimatePresence>{more && <MoreSheet films={more} onClose={() => setMore(null)} />}</AnimatePresence>
        <AnimatePresence>
          {sharing && <SlideShare slide={slide} background={background} year={year} username={username} onClose={() => setSharing(false)}
            props={{ onMore: () => {}, onReplay: replay, background, theme, username, favourites, onPick }} />}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
