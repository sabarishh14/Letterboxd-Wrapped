import { useEffect, useMemo, useRef, useState } from 'react';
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
const HOLD = 1750;          // the name and what it stands for, before it goes
const FLY = 750;            // up to the top of the page (and a moment more: the page redraws once it's over)
const WAIT = 600;           // at most, for the first posters (most come from the browser's cache)
const SPEEDS = [1, 0.84, 1.1, 0.92, 1.04, 0.88, 1.12, 0.95, 1];   // each column its own pace

// For a first visit, before there's a diary: cards with the names.
const FAMOUS = [
  ['The Godfather', 1972], ['Parasite', 2019], ['Spirited Away', 2001], ['Nayakan', 1987], ['Pulp Fiction', 1994],
  ['In the Mood for Love', 2000], ['RRR', 2022], ['Interstellar', 2014], ['Anbe Sivam', 2003], ['Memories of Murder', 2003],
  ['Pather Panchali', 1955], ['The Dark Knight', 2008], ['Kumbalangi Nights', 2019], ['Seven Samurai', 1954], ['Sholay', 1975],
  ['Whiplash', 2014], ['Super Deluxe', 2019], ['Oldboy', 2003], ['La La Land', 2016], ['Premam', 2015],
  ['2001: A Space Odyssey', 1968], ['Vikram', 2022], ['Chungking Express', 1994], ['Mad Max: Fury Road', 2015], ['Lagaan', 2001],
  ['Taxi Driver', 1976], ['Drishyam', 2013], ['Everything Everywhere All at Once', 2022], ['Tokyo Story', 1953], ['Kaithi', 2019],
  ['Moonlight', 2016], ['Baahubali 2', 2017], ['Past Lives', 2023], ['Goodfellas', 1990], ['Asuran', 2019],
  ['Portrait of a Lady on Fire', 2019], ['3 Idiots', 2009], ['Aftersun', 2022], ['Blade Runner', 1982], ['Jai Bhim', 2021],
];

/** The wall's films: the newest first, each once, with famous ones after if the diary's short. */
function tilesOf(entries, films) {
  const seen = new Set(), tiles = [];
  for (let i = entries.length - 1; i >= 0 && tiles.length < 150; i--) {
    const e = entries[i];
    if (seen.has(e.filmKey)) continue;
    seen.add(e.filmKey);
    const film = films[e.filmKey];
    tiles.push({ title: e.title, year: film?.release_year || e.year, poster: poster(film?.poster_path, 'w342') });
  }
  for (const [title, year] of FAMOUS) {
    if (tiles.length >= 16) break;
    tiles.push({ title, year, poster: null });
  }
  return tiles.map((t, i) => ({ ...t, angle: (i * 47) % 360 }));
}

/** How big the wall is: wider than the screen (it's tilted), and tall enough to roll a long way. */
function layoutOf() {
  const w = window.innerWidth, h = window.innerHeight;
  const cols = w >= 1100 ? 9 : w >= 700 ? 6 : 4, gap = w >= 700 ? 14 : 10;
  const wallW = Math.round(w * 1.3), tileW = Math.round((wallW - gap * (cols - 1)) / cols), tileH = Math.round(tileW * 1.5);
  const rows = Math.ceil((h * 3.2) / (tileH + gap));
  const travel = (rows * (tileH + gap) - h * 1.4) / Math.max(...SPEEDS);
  return { cols, gap, wallW, tileW, tileH, rows, travel, onScreen: Math.ceil(h / (tileH + gap)) + 1 };
}

/** A poster, or a card with the name in full when there's none (yet). */
const Tile = ({ tile, height }) => (
  <span className="intro-tile" style={{ height, '--a': `${tile.angle}deg` }}>
    <span className="intro-tile-name"><b>{tile.title}</b>{tile.year && <small>{tile.year}</small>}</span>
    {tile.poster && <img src={tile.poster} alt="" decoding="async" draggable={false} onError={e => { e.currentTarget.style.display = 'none'; }} />}
  </span>
);

/**
 *   entries, films   the diary, oldest first, and what's known of its films (none on a first visit)
 *   onDone()         it's over: the page's own big name takes over
 */
export default function Intro({ entries, films, onDone }) {
  const [geo] = useState(layoutOf);
  const tiles = useMemo(() => tilesOf(entries, films), [entries, films]);
  const count = useMemo(() => new Set(entries.map(e => e.filmKey)).size, [entries]);
  const columns = useMemo(() => Array.from({ length: geo.cols }, (_, c) =>
    Array.from({ length: geo.rows }, (_, r) => tiles[(r * geo.cols + c) % tiles.length])), [geo, tiles]);
  const [phase, setPhase] = useState('load');           // load, roll, squeeze, word, out
  const [fly, setFly] = useState(null);                 // where the name goes: {x, y, scale}
  const name = useRef(null), wall = useRef(null), done = useRef(onDone);
  done.current = onDone;
  const startAt = (c) => -(c % 2) * geo.tileH * 0.5;    // every other column half a poster up, like bricks

  // A moment for the first posters on screen, so the wall doesn't start with gaps.
  useEffect(() => {
    let over = false;
    const go = () => { if (!over) { over = true; setPhase(p => (p === 'load' ? 'roll' : p)); } };
    const first = [...new Set(columns.flatMap(col => col.slice(0, geo.onScreen)).map(t => t.poster).filter(Boolean))];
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
        <div ref={wall} className="intro-wall" style={{ width: geo.wallW, marginLeft: -geo.wallW / 2, gap: geo.gap }}>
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
