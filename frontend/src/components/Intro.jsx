import { useEffect, useMemo, useRef, useState } from 'react';

// The opening. Everything you've watched rolls past like end credits, faster and faster, gets
// squeezed flat into a line of light, and comes out as four letters: too long, didn't watch.
// (Except you did.) Then the word flies up into its place in the header. A tap skips it.
// It's all CSS animation, so it stays smooth while the page loads underneath.

const ROLL = 1500;          // the credits, ms
const SQUEEZE = 450;        // flattened into a line
const HOLD = 1250;          // the word, before it goes
const FLY = 700;            // up into the header (and a moment more: the page redraws once it's over)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// For a first visit, before there's a diary to roll.
const FAMOUS = [
  ['The Godfather', 1972], ['Parasite', 2019], ['Spirited Away', 2001], ['Nayakan', 1987], ['Pulp Fiction', 1994],
  ['In the Mood for Love', 2000], ['RRR', 2022], ['Interstellar', 2014], ['Anbe Sivam', 2003], ['Memories of Murder', 2003],
  ['Pather Panchali', 1955], ['The Dark Knight', 2008], ['Kumbalangi Nights', 2019], ['Seven Samurai', 1954], ['Sholay', 1975],
  ['Whiplash', 2014], ['Super Deluxe', 2019], ['Oldboy', 2003], ['La La Land', 2016], ['Premam', 2015],
  ['2001: A Space Odyssey', 1968], ['Vikram', 2022], ['Chungking Express', 1994], ['Mad Max: Fury Road', 2015], ['Lagaan', 2001],
  ['Taxi Driver', 1976], ['Drishyam', 2013], ['Everything Everywhere All at Once', 2022], ['Tokyo Story', 1953], ['Kaithi', 2019],
  ['Moonlight', 2016], ['Baahubali 2', 2017], ['Past Lives', 2023], ['Goodfellas', 1990], ['Asuran', 2019],
  ['Portrait of a Lady on Fire', 2019], ['3 Idiots', 2009], ['Aftersun', 2022], ['Blade Runner', 1982], ['Jai Bhim', 2021],
  ['The Matrix', 1999], ['Amélie', 2001], ['Vikram Vedha', 2017], ['Oppenheimer', 2023], ['City of God', 2002],
  ['Dangal', 2016], ['Perfect Days', 2023], ['Get Out', 2017], ['Psycho', 1960], ['Dune: Part Two', 2024],
  ['Before Sunrise', 1995], ['Manjummel Boys', 2024], ['The Grand Budapest Hotel', 2014], ['Anora', 2024], ['Casablanca', 1942],
  ['Paris, Texas', 1984], ['Jaws', 1975], ['Her', 2013], ['Stalker', 1979], ['Ratatouille', 2007],
];

/** The credits: the newest films first, one line each, then famous ones if the diary's short. */
function creditsOf(entries) {
  const seen = new Set(), lines = [];
  for (let i = entries.length - 1; i >= 0 && lines.length < 90; i--) {
    const e = entries[i];
    if (seen.has(e.filmKey)) continue;
    seen.add(e.filmKey);
    lines.push({ key: e.id, title: e.title, side: `${Number(e.date.slice(8))} ${MONTHS[Number(e.date.slice(5, 7)) - 1]} ’${e.date.slice(2, 4)}` });
  }
  for (const [title, year] of FAMOUS) {
    if (lines.length >= 60) break;
    if (!lines.some(l => l.title === title)) lines.push({ key: title, title, side: String(year) });
  }
  return lines;
}

/** The same lines from another point: the columns at the sides on a wide screen. */
const turned = (lines, by) => lines.map((_, i) => lines[(i + by) % lines.length]);

/**
 *   entries    the diary, oldest first (none on a first visit)
 *   onDone()   it's over: the header's own word takes over
 */
export default function Intro({ entries, onDone }) {
  const lines = useMemo(() => creditsOf(entries), [entries]);
  const films = useMemo(() => new Set(entries.map(e => e.filmKey)).size, [entries]);
  const [wide] = useState(() => window.innerWidth >= 900);
  const [phase, setPhase] = useState('roll');           // roll, squeeze, word, out
  const [fly, setFly] = useState(null);                 // where the word goes: {x, y, scale}
  const word = useRef(null), done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const order = ['roll', 'squeeze', 'word', 'out'];
    const at = (ms, next) => setTimeout(() => setPhase(p => (order.indexOf(p) < order.indexOf(next) ? next : p)), ms);
    const timers = [at(ROLL, 'squeeze'), at(ROLL + SQUEEZE - 80, 'word'), at(ROLL + SQUEEZE + HOLD, 'out')];
    const skip = () => setPhase('out');
    window.addEventListener('keydown', skip);
    return () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', skip); };
  }, []);

  // Off to the header: the word lands exactly where the header's own is, then that one shows.
  useEffect(() => {
    if (phase !== 'out') return undefined;
    const own = word.current.getBoundingClientRect();
    const target = document.querySelector('.topbar .brand-word')?.getBoundingClientRect();
    setFly(target?.width ? {
      x: target.left + target.width / 2 - (own.left + own.width / 2),
      y: target.top + target.height / 2 - (own.top + own.height / 2),
      scale: target.width / own.width,
    } : { x: 0, y: -own.top, scale: 0.2 });
    const t = setTimeout(() => done.current(), FLY + 150);
    return () => clearTimeout(t);
  }, [phase]);

  const column = (list, kind, ms) => (
    <div className={`intro-col ${kind}`} style={{ animationDuration: `${ms}ms` }}>
      {list.map((l, i) => <div key={`${l.key}-${i}`} className="intro-line"><small>{l.side}</small><b>{l.title}</b></div>)}
    </div>
  );
  const shown = phase === 'word' || phase === 'out';
  return (
    <div className={`intro ${phase}`} onPointerDown={() => setPhase('out')} aria-hidden="true">
      <div className="intro-bg" />
      <div className="intro-roll">
        {wide && column(turned(lines, 17), 'side', ROLL + SQUEEZE - 250)}
        {column(lines, 'main', ROLL + SQUEEZE)}
        {wide && column(turned(lines, 41), 'side', ROLL + SQUEEZE + 200)}
      </div>
      {phase !== 'roll' && <i className="intro-bar" />}
      <div className="intro-center">
        {shown && <i className="intro-ring" />}
        <div ref={word} className="intro-word wordmark" style={fly ? { transform: `translate(${fly.x}px, ${fly.y}px) scale(${fly.scale})` } : undefined}>
          {shown && ['T', 'L', 'D', 'W'].map((c, i) => <span key={c} style={{ '--i': i }}>{c}</span>)}
        </div>
        <div className="intro-caption">
          {shown && <small>for Letterboxd</small>}
          {shown && <p>{films > 1 ? `${films.toLocaleString('en-IN')} films. 4 letters.` : 'Too long. Did watch.'}</p>}
        </div>
      </div>
      <div className="intro-skip">Tap to skip</div>
    </div>
  );
}
