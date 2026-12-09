import { useEffect, useMemo, useRef, useState } from 'react';
import { filmKeyOf } from '../lib/diary.js';
import { poster } from '../lib/format.js';
import { Lockup } from './ui.jsx';

// The opening. A tilted wall of every poster you've watched rolls up, faster and faster, gets
// squeezed flat into a line of light, and comes out as four letters: too long, didn't watch.
// (Except you did: the "n't" gets struck out.) Then the name settles at the top of the page, where
// the page's own big one is. A tap skips it.
// Everything that moves is a transform or opacity, run by the browser's compositor (CSS, or the Web
// Animations API for the wall's columns), so it stays smooth in every browser while the page loads.

const ROLL = 1500;          // the wall, ms
const SQUEEZE = 450;        // flattened into a line
const HOLD = 2700;          // the name and what it stands for: time to read it, the "n't" struck at 1.9s, then it goes
const FLY = 750;            // up to the top of the page (and a moment more: the page redraws once it's over)
const WAIT = 1100;          // at most, for the posters on screen first (small ones, and often in the cache already)
const SPEEDS = [1, 0.84, 1.1, 0.92, 1.04, 0.88, 1.12, 0.95, 1];   // each column its own pace

// For a first visit, before there's a diary (and to fill out a short one).
const FAMOUS = [
  ['The Godfather', 1972, '/3bhkrj58Vtu7enYsRolD1fZdja1.jpg'], ['Parasite', 2019, '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg'], ['Spirited Away', 2001, '/jUo8cNmU400WtZiJss45HNXlQ2e.jpg'],
  ['Nayakan', 1987, '/hnCKKPG5VkUiGQV0DTniyMTEZsT.jpg'], ['Pulp Fiction', 1994, '/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg'], ['In the Mood for Love', 2000, '/8BgGbbWiLNhPtkMkN0gGTnbtvBv.jpg'],
  ['RRR', 2022, '/wE0I6efAW4cDDmZQWtwZMOW44EJ.jpg'], ['Interstellar', 2014, '/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg'], ['Anbe Sivam', 2003, '/nT556HbikCCLABe8xQ4zQ2QIb0O.jpg'],
  ['Memories of Murder', 2003, '/jcgUjx1QcupGzjntTVlnQ15lHqy.jpg'], ['Pather Panchali', 1955, '/frZj5djlU9hFEjMcL21RJZVuG5O.jpg'], ['The Dark Knight', 2008, '/qJ2tW6WMUDux911r6m7haRef0WH.jpg'],
  ['Kumbalangi Nights', 2019, '/lJ3RvIirE2C7gdBKvPRaoQ3iCo2.jpg'], ['Seven Samurai', 1954, '/lOMGc8bnSwQhS4XyE1S99uH8NXf.jpg'], ['Sholay', 1975, '/ya9bwgqA4eNl5bQ9QqS0jcmRoBS.jpg'],
  ['Whiplash', 2014, '/7fn624j5lj3xTme2SgiLCeuedmO.jpg'], ['Super Deluxe', 2019, '/rTsYDdFWyw87CTk4YgJO6nYmVcJ.jpg'], ['Oldboy', 2003, '/pWDtjs568ZfOTMbURQBYuT4Qxka.jpg'],
  ['La La Land', 2016, '/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg'], ['Premam', 2015, '/wfMgsfDrtouYOM6MbrkHtU96Xij.jpg'], ['2001: A Space Odyssey', 1968, '/ve72VxNqjGM69Uky4WTo2bK6rfq.jpg'],
  ['Vikram', 2022, '/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg'], ['Chungking Express', 1994, '/43I9DcNoCzpyzK8JCkJYpHqHqGG.jpg'], ['Mad Max: Fury Road', 2015, '/ulcAi4dKpAjHwYGS08vNyx9H6I9.jpg'],
  ['Lagaan', 2001, '/yNX9lFRAFeNLNRIXdqZK9gYrYKa.jpg'], ['Taxi Driver', 1976, '/ekstpH614fwDX8DUln1a2Opz0N8.jpg'], ['Drishyam', 2013, '/gPBldHTnqpgsrnDnSrAlFwE6Q1t.jpg'],
  ['Everything Everywhere All at Once', 2022, '/u68AjlvlutfEIcpmbYpKcdi09ut.jpg'], ['Tokyo Story', 1953, '/g2YbTYKpY7N2yDSk7BfXZ18I5QV.jpg'], ['Kaithi', 2019, '/hOF9CgPsy9aLr5GJEBESC8MEXFy.jpg'],
  ['Moonlight', 2016, '/qLnfEmPrDjJfPyyddLJPkXmshkp.jpg'], ['Baahubali 2', 2017, '/21sC2assImQIYCEDA84Qh9d1RsK.jpg'], ['Past Lives', 2023, '/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg'],
  ['Goodfellas', 1990, '/9OkCLM73MIU2CrKZbqiT8Ln1wY2.jpg'], ['Asuran', 2019, '/Elnp3XrAlMM30dil8rbL7D9XeP.jpg'], ['Portrait of a Lady on Fire', 2019, '/2LquGwEhbg3soxSCs9VNyh5VJd9.jpg'],
  ['3 Idiots', 2009, '/66A9MqXOyVFCssoloscw79z8Tew.jpg'], ['Aftersun', 2022, '/evKz85EKouVbIr51zy5fOtpNRPg.jpg'], ['Blade Runner', 1982, '/63N9uy8nd9j7Eog2axPQ8lbr3Wj.jpg'],
  ['Jai Bhim', 2021, '/ehybiOtBUtrMkmtB39zQEtq1Jie.jpg'],
];

/**
 * The wall's films, each once, in the order they get the best places: the four favourites on your
 * profile, every film you gave five stars, and the ones you've watched most. Only those: a wall of
 * what you love. When that's not many yet, the ones you gave a heart or four and a half stars, then
 * the newest; famous ones fill out a short diary. Posters are the small size: they fly past, and
 * it's the size the rest of the app shows.
 */
function tilesOf(entries, films, favourites, most) {
  const times = {}, best = {}, last = {}, hearts = new Set();
  entries.forEach((e, i) => {
    times[e.filmKey] = (times[e.filmKey] || 0) + 1;
    best[e.filmKey] = Math.max(best[e.filmKey] || 0, Number(e.rating) || 0);
    last[e.filmKey] = i;
    if (e.liked) hearts.add(e.filmKey);
  });
  const newest = Object.keys(last).sort((a, b) => last[b] - last[a]);
  const fives = newest.filter(k => best[k] >= 5);
  const rewatched = newest.filter(k => times[k] >= 2).sort((a, b) => times[b] - times[a]).slice(0, 12);
  // Five stars and rewatches taken in turn, so the best places get some of each.
  const keys = favourites.map(f => filmKeyOf(f.title, f.year)).filter(k => k in last);
  for (let i = 0; i < Math.max(fives.length, rewatched.length * 2); i++) {
    if (i < fives.length) keys.push(fives[i]);
    if (i % 2 && rewatched[i >> 1]) keys.push(rewatched[i >> 1]);
  }
  for (const more of [newest.filter(k => hearts.has(k) || best[k] >= 4.5), newest]) {
    if (new Set(keys).size < 30) keys.push(...more.slice(0, 30));
  }
  const tiles = [...new Set(keys)].slice(0, most).map(k => {
    const e = entries[last[k]], film = films[k];
    return { title: e.title, year: film?.release_year || e.year, poster: poster(film?.poster_path, 'w185') };
  });
  const mine = new Set(tiles.map(t => `${t.title}|${t.year}`.toLowerCase()));
  for (const [title, year, path] of FAMOUS) {
    if (tiles.length >= 24) break;
    if (!mine.has(`${title}|${year}`.toLowerCase())) tiles.push({ title, year, poster: poster(path, 'w185') });
  }
  return tiles.map((t, i) => ({ ...t, angle: (i * 47) % 360 }));
}

/**
 * How big the wall is. It turns about a point a little above the middle of the screen, so it leans
 * about as far at the top as at the bottom; and it's wide enough, and starts high enough, that the
 * tilt never shows a corner. A tall screen needs it wider: the top is further from the middle.
 */
function layoutOf() {
  const w = window.innerWidth, h = window.innerHeight;
  const wallW = Math.round(w * 1.22 + h * 0.12), gap = w >= 700 ? 14 : 10;
  const cols = w >= 1100 ? Math.min(16, Math.round(wallW / 205)) : Math.round(wallW / (w >= 700 ? 170 : 125));
  const tileW = Math.round((wallW - gap * (cols - 1)) / cols), tileH = Math.round(tileW * 1.5), step = tileH + gap;
  const top = -Math.round(h * 0.25), pivot = Math.round(h * 0.42) - top;
  const rows = Math.ceil((h * 3.4) / step);
  const travel = (rows * step - h * 1.6) / Math.max(...SPEEDS);
  // The rows on screen as it starts, slow: the ones seen best.
  const from = Math.floor(-top / step), to = Math.ceil((h - top) / step);
  return { cols, gap, wallW, tileW, tileH, top, pivot, rows, travel, from, to };
}

/**
 * Which tile goes where: the films first in line get the places seen longest, the middle of the
 * first screen (the wall is slow to start), away from the edges, which the tilt cuts off. The rest
 * fly past below.
 */
function placesOf(geo) {
  const w = window.innerWidth, places = [];
  for (let c = 0; c < geo.cols; c++) {
    const x = Math.abs(-geo.wallW / 2 + c * (geo.tileW + geo.gap) + geo.tileW / 2);
    const edge = (x > w / 2 - geo.tileW / 4 ? 2.5 : 0) + (0.9 * x) / w;   // and in a row, the middle first
    for (let r = 0; r < geo.rows; r++) {
      const score = r < geo.from ? 1000 + r : r <= geo.to ? Math.abs(r + 0.5 - (geo.from + geo.to + 1) / 2) : r;   // above the screen: never seen
      places.push({ c, r, score: score + edge });
    }
  }
  return places.sort((a, b) => a.score - b.score || a.r - b.r || a.c - b.c);
}

/** The wall, decided once: a sync that lands while it plays doesn't reshuffle it. */
function wallOf(entries, films, favourites) {
  const geo = layoutOf(), places = placesOf(geo);
  const tiles = tilesOf(entries, films, favourites, places.length);
  const columns = Array.from({ length: geo.cols }, () => []);
  places.forEach((p, i) => { columns[p.c][p.r] = tiles[i % tiles.length]; });
  return { geo, columns };
}

/**
 * A poster, faded in once it's here, or a card with the name in full when there's none. (Not the
 * name under a poster still on its way: that reads as a broken wall.)
 */
const Tile = ({ tile, height }) => (
  <span className={`intro-tile${tile.poster ? ' pic' : ''}`} style={{ height, '--a': `${tile.angle}deg` }}>
    <span className="intro-tile-name"><b>{tile.title}</b>{tile.year && <small>{tile.year}</small>}</span>
    {tile.poster && (
      <img src={tile.poster} alt="" decoding="async" draggable={false}
        onLoad={e => e.currentTarget.classList.add('on')}
        onError={e => { e.currentTarget.parentNode.classList.remove('pic'); e.currentTarget.style.display = 'none'; }} />
    )}
  </span>
);

/**
 *   entries, films   the diary, oldest first, and what's known of its films (none on a first visit)
 *   favourites       the four on the Letterboxd profile, [{title, year}], when an export said
 *   onDone()         it's over: the page's own big name takes over
 */
export default function Intro({ entries, films, favourites = [], onDone }) {
  const [{ geo, columns }] = useState(() => wallOf(entries, films, favourites));
  const count = useMemo(() => new Set(entries.map(e => e.filmKey)).size, [entries]);
  const [phase, setPhase] = useState('load');           // load, roll, squeeze, word, out
  const [fly, setFly] = useState(null);                 // where the name goes: {x, y, scale}
  const name = useRef(null), wall = useRef(null), done = useRef(onDone);
  done.current = onDone;
  const startAt = (c) => -(c % 2) * geo.tileH * 0.5;    // every other column half a poster up, like bricks

  // A moment for the first posters on screen, so the wall doesn't start with gaps.
  useEffect(() => {
    let over = false;
    const go = () => { if (!over) { over = true; setPhase(p => (p === 'load' ? 'roll' : p)); } };
    const first = [...new Set(columns.flatMap(col => col.slice(geo.from, geo.to + 1)).map(t => t.poster).filter(Boolean))];
    Promise.all(first.map(src => { const img = new Image(); img.src = src; return img.decode().catch(() => {}); })).then(go);
    const t = setTimeout(go, WAIT);
    const skip = () => setPhase('out');
    window.addEventListener('keydown', skip);
    return () => { over = true; clearTimeout(t); window.removeEventListener('keydown', skip); };
  }, [columns, geo]);

  // Then it runs: the wall rolls, and the rest follows on the clock.
  const rolling = phase !== 'load';
  useEffect(() => {
    if (!rolling) return undefined;
    [...wall.current.children].forEach((col, c) => col.animate(
      [{ transform: `translateY(${startAt(c)}px)` }, { transform: `translateY(${startAt(c) - geo.travel * SPEEDS[c % SPEEDS.length]}px)` }],
      { duration: ROLL + SQUEEZE, easing: 'cubic-bezier(0.45, 0, 0.9, 0.35)', fill: 'forwards' }));
    const order = ['roll', 'squeeze', 'word', 'out'];
    const at = (ms, next) => setTimeout(() => setPhase(p => (order.indexOf(p) < order.indexOf(next) ? next : p)), ms);
    const timers = [at(ROLL, 'squeeze'), at(ROLL + SQUEEZE - 80, 'word'), at(ROLL + SQUEEZE + HOLD, 'out')];
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolling, geo]);

  // Nothing under it is drawn until the name heads for the page: every browser keeps up better
  // with only the wall to move. (It's still laid out, so the name can find where it lands.)
  useEffect(() => {
    document.body.classList.toggle('intro-cover', phase !== 'out');
    return () => document.body.classList.remove('intro-cover');
  }, [phase]);

  // Up to the page's big name: it lands exactly on it, then that one shows.
  useEffect(() => {
    if (phase !== 'out') return undefined;
    const own = name.current.getBoundingClientRect();
    const target = document.querySelector('.masthead .lockup')?.getBoundingClientRect();
    setFly(target?.width ? {
      x: target.left + target.width / 2 - (own.left + own.width / 2),
      y: target.top + target.height / 2 - (own.top + own.height / 2),
      scale: target.width / own.width,
    } : { x: 0, y: -own.top, scale: 0.2 });
    const t = setTimeout(() => done.current(), FLY + 150);
    return () => clearTimeout(t);
  }, [phase]);

  const shown = phase === 'word' || phase === 'out';
  return (
    <div className={`intro ${phase}`} onPointerDown={() => setPhase('out')} aria-hidden="true">
      <div className="intro-bg" />
      <div className="intro-roll">
        <div ref={wall} className="intro-wall" style={{ top: geo.top, width: geo.wallW, marginLeft: -geo.wallW / 2, gap: geo.gap, transformOrigin: `50% ${geo.pivot}px` }}>
          {columns.map((col, c) => (
            <div key={c} className="intro-col" style={{ width: geo.tileW, gap: geo.gap, transform: `translateY(${startAt(c)}px)` }}>
              {col.map((tile, r) => <Tile key={r} tile={tile} height={geo.tileH} />)}
            </div>
          ))}
        </div>
      </div>
      {phase !== 'roll' && phase !== 'load' && <i className="intro-bar" />}
      <div className="intro-center">
        {shown && <i className="intro-ring" />}
        <div ref={name} className="intro-lockup" style={fly ? { transform: `translate(${fly.x}px, ${fly.y}px) scale(${fly.scale})` } : undefined}>
          {shown && <Lockup />}
        </div>
        {shown && <p className="intro-count">{count > 1 ? `${count.toLocaleString('en-IN')} films. 4 letters.` : 'Too long. Did watch.'}</p>}
      </div>
      <div className="intro-skip">Tap to skip</div>
    </div>
  );
}
