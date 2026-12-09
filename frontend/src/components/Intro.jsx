import { useEffect, useMemo, useRef, useState } from 'react';
import { filmKeyOf } from '../lib/diary.js';
import { poster } from '../lib/format.js';
import { Lockup } from './ui.jsx';

// The opening. A tilted wall of every poster you've watched rolls up, faster and faster, gets
// squeezed flat into a line of light, and comes out as four letters: too long, didn't watch.
// (Except you did: the "n't" gets struck out.) Then the name settles: on the start page's own big
// one, or, once there's a diary, its four letters fly into the header's corner. A tap skips it.
// Everything that moves is a transform or opacity, run by the browser's compositor (CSS, or the Web
// Animations API for the wall's columns), so it stays smooth in every browser while the page loads.

const ROLL = 2600;          // the wall, ms: a slow drift for a while, then faster and faster
const SQUEEZE = 450;        // flattened into a line
const HOLD = 2700;          // the name and what it stands for: time to read it, the "n't" struck at 1.9s, then it goes
const FLY = 750;            // to where it settles (and a moment more: the page redraws once it's over)
const WAIT = 1100;          // at most, for the posters on screen first (small ones, and often in the cache already)
const SPEEDS = [1, 0.84, 1.1, 0.92, 1.04, 0.88, 1.12, 0.95, 1];   // each column its own pace

// For a first visit, before there's a diary (and to fill out a short one): the wall of the one who
// made this. Four favourites, five-star films and rewatches, in the order they get the best places.
const MAKERS = [
  ['Interstellar', 2014, '/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg'], ['Vada Chennai', 2018, '/tl3WcNY41um1OOsjr3z6eqK31yN.jpg'],
  ['Velaiyilla Pattathari', 2014, '/fQ8JzXRf68xlzyquLn7TEe3S2Nh.jpg'], ['Ante... Sundaraniki!', 2022, '/yzMsEhiW8ip3hweLCnu48t4RdWD.jpg'],
  ['Avengers: Endgame', 2019, '/jtDv3lCnST0fZRvdYFwR5CVwK2x.jpg'], ['Ala Vaikunthapurramuloo', 2020, '/2rzORJaegE2bbKNVkQXbZCeV0BP.jpg'],
  ['C/o Kancharapalem', 2018, '/fDsN0xMM7OUJohZbCxjMB3JXu8h.jpg'], ['Dasavatharam', 2008, '/6JVJEJmFb0cL7r7p00BvNDeC70Y.jpg'],
  ['Spider-Man: Across the Spider-Verse', 2023, '/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg'],
  ['Spider-Man: Into the Spider-Verse', 2018, '/iiZZdoQBEYBv6id8su7ImL0oCbD.jpg'], ['Master', 2021, '/wjbOlovDadOdPKkSAMohLCjbIsc.jpg'],
  ['Spider-Man: No Way Home', 2021, '/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg'], ['Inception', 2010, '/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg'],
  ['Dragon', 2025, '/vKNJPuejtE6Xrp6RK6LKsQcbL8L.jpg'], ['Mukundan Unni Associates™', 2022, '/7aEuV7eLbc0KXVBbtRZr1avWjSL.jpg'],
  ['Varisu', 2023, '/iMUIsV6u0pPqfv1j8tGxbJw40sw.jpg'], ['Avengers: Infinity War', 2018, '/7WsyChQLEftFiDOVTGkv3hFpyyt.jpg'],
  ['Modern Love Chennai', 2023, '/AuKtpbcL1OS2S7kIFRkHXvjcBr7.jpg'], ['Marty Supreme', 2025, '/lYWEXbQgRTR4ZQleSXAgRbxAjvq.jpg'],
  ['Vasool Raja MBBS', 2004, '/fJwUMkSMHGhvJmGnbXhxL1goz9u.jpg'], ['Jailer', 2023, '/pTmMxAHqX4vsIDE6HPPxOR0Q6TN.jpg'],
  ['Mankatha', 2011, '/tZnDKJyUYfZKKPfBgVheU9vKlUo.jpg'], ['Avatar', 2009, '/gKY6q7SjCkAU6FqvqWybDYgUKIF.jpg'],
  ['Sivaji: The Boss', 2007, '/t5oPb8q91gdClkyJG2hxyebEglv.jpg'], ['F1', 2025, '/9PXZIUsSDh4alB80jheWX4fhZmy.jpg'],
  ['Lubber Pandhu', 2024, '/jNyLZjIgaYVkBli2JihHwABlAPY.jpg'], ['About Time', 2013, '/ls6zswrOZVhCXQBh96DlbnLBajM.jpg'],
  ['Prince', 2022, '/clQbK0qqazhySSHYmekPL3gDieu.jpg'], ['Spider-Man 2', 2004, '/aGuvNAaaZuWXYQQ6N2v7DeuP6mB.jpg'],
  ['Bāhubali: The Epic', 2025, '/z9YIo2qscyaXYgRqIdRJtND3bw8.jpg'], ['Cha Cha Real Smooth', 2022, '/iUvoVhvwTlP8DofoqeIu7QAGLAe.jpg'],
  ['Madras Matinee', 2025, '/gydwfpaMZtTdR5zOgLSPRWDoEJg.jpg'], ['Top Gun: Maverick', 2022, '/n0YuM4f5lvGAP6MAW2kBIzugXnc.jpg'],
  ['Rush', 2013, '/yqR7mzBKCv1ih6F2cXa0I8vFh3v.jpg'], ['Sarpatta Parambarai', 2021, '/3f2KrEoOTmQxfDWgeqqLQ1rCYWP.jpg'],
  ['Ko', 2011, '/oe91RGQkLROh0rTNoStnse1p0qw.jpg'], ['Ayan', 2009, '/49UwEe5U1GuRC6W7difviwCgde2.jpg'],
  ['Viduthalai: Part I', 2023, '/oTxPji8PY3PL0SK9e4mkt2laJKg.jpg'], ['K. D.', 2019, '/7xwBhwz89UtTgp8KiCbwz7QP2Xs.jpg'],
  ['35 - Chinna Katha Kaadu', 2024, '/8Wssy3WJYeF3QFu6E5c1iW74YjQ.jpg'], ['Children of Men', 2006, '/k9IAS4TehZFcKi4HVByxZNPfqex.jpg'],
  ['Jersey', 2019, '/bU9q9yVtxeBiC0Do27CekHXNE6D.jpg'], ['Naduvula Konjam Pakkatha Kaanom', 2012, '/gxctFZomHuWDhmCpi57g87eooeK.jpg'],
  ['Kaththi', 2014, '/y8hvai0Y96Fz1yqyvtAG0hnATuZ.jpg'], ['Uncut Gems', 2019, '/6XN1vxHc7kUSqNWtaQKN45J5x2v.jpg'],
  ['Rise of the Planet of the Apes', 2011, '/oqA45qMyyo1TtrnVEBKxqmTPhbN.jpg'], ['Rab Ne Bana Di Jodi', 2008, '/m8x6I2qf3R98HtF4DmJXcdxCU64.jpg'],
  ['Ghilli', 2004, '/aUvUohnBgX5sbuMKNyKDAPAoVNc.jpg'], ['Tumbbad', 2018, '/z1xOCxw780WFJC5uCTMfCkQ4Agi.jpg'],
  ['Jan-e-Man', 2021, '/l7F5fx3wJBCOCfBjti5Ftq14kwe.jpg'], ['Three of Us', 2022, '/5KQTxjyfhbSrsjkgG1oKFWIIaKN.jpg'],
  ['12th Fail', 2023, '/eebUPRI4Z5e1Z7Hev4JZAwMIFkX.jpg'], ['Paruthiveeran', 2007, '/otDs2Cfi2MPZ5DmsH7QaN8clEpR.jpg'],
  ['Onaayum Aattukkuttiyum', 2013, '/iiA4VggMIsgeZORP0BXdGUQPFIp.jpg'], ['Chithha', 2023, '/5JdoPaXlLt4fYu2V8Ug12QRiQ89.jpg'],
  ['Yaaradi Nee Mohini', 2008, '/emIDouqFJotrL5u995YLvhZKTKE.jpg'], ['Dumb Money', 2023, '/e9u7luSxFKOZgPTB9XHFnPArGdP.jpg'],
  ['Jigarthanda', 2014, '/oDcQE70RYc78iBYgHRknl64QKTu.jpg'], ['Guardians of the Galaxy Vol. 3', 2023, '/r2J02Z2OpNTctfOSN1Ydgii51I3.jpg'],
  ['Missing', 2023, '/wEOUYSU5Uf8J7152PT6jdb5233Y.jpg'], ['Sillu Karuppatti', 2019, '/zMrLXaRbbdSmRiQZo2byeVMmvzU.jpg'],
  ['Thuppakki', 2012, '/uTQNCqMnSDbZghFYNmzDvTVD413.jpg'], ['Kattradhu Thamizh', 2007, '/gFbTox7xmHrBM7LvM1ALmUvcbpk.jpg'],
  ['Iravin Nizhal', 2022, '/6wuyQ6rmDoHdorGO2wrmxPclqgW.jpg'], ['Game Over', 2019, '/sqXxW8iHcPbqL1k51mygNC0xqcv.jpg'],
  ['12 Angry Men', 1957, '/zhG3vKWyDRaZYoaww1UVAi29T9h.jpg'], ['Searching', 2018, '/yuAPCsCGJGSxA7YOW4elF5JNrzK.jpg'],
  ['Whiplash', 2014, '/7fn624j5lj3xTme2SgiLCeuedmO.jpg'], ['Vikram', 2022, '/774UV1aCURb4s4JfEFg3IEMu5Zj.jpg'],
  ['Ford v Ferrari', 2019, '/dR1Ju50iudrOh3YgfwkAU1g2HZe.jpg'], ['Kadaisi Vivasayi', 2021, '/8TNnEojAEc8Kt6HMWgQNRPcL9J3.jpg'],
  ['CODA', 2021, '/BzVjmm8l23rPsijLiNLUzuQtyd.jpg'], ['Harry Potter 20th Anniversary: Return to Hogwarts', 2022, '/jntLBq0MLR3hrwKaTQswxACRPMs.jpg'],
  ['Ustad Hotel', 2012, '/88QYspKRArRutF3t0Bzj0JYFlcI.jpg'], ['1917', 2019, '/iZf0KyrE25z1sage4SYFLCCrMi9.jpg'],
  ['Oldboy', 2003, '/pWDtjs568ZfOTMbURQBYuT4Qxka.jpg'], ['Hridayam', 2022, '/rMNzpbruCuBmYPWhaNLrKOlNKcu.jpg'],
  ['The Truman Show', 1998, '/vuza0WqY239yBXOadKlGwJsZJFE.jpg'], ['#Home', 2021, '/pNG5VujToJkZNm6ZR9i6pJx5tsY.jpg'],
  ['tick, tick... BOOM!', 2021, '/DPmfcuR8fh8ROYXgdjrAjSGA0o.jpg'], ["Hachi: A Dog's Tale", 2009, '/lsy3aEsEfYIHdLRk4dontZ4s85h.jpg'],
  ['Zindagi Na Milegi Dobara', 2011, '/hKO9O715wYxjkQSEv47giCYcyO8.jpg'], ['The Social Network', 2010, '/n0ybibhJtQ5icDqTp8eRytcIHJx.jpg'],
];

/**
 * The wall's films, each once, in the order they get the best places: the four favourites on your
 * profile, every film you gave five stars, and the ones you've watched most. Only those: a wall of
 * what you love. When that's not many yet, the ones you gave a heart or four and a half stars, then
 * the newest; the maker's fill out a short diary, and are the whole wall before there's one. Posters are the small size: they fly past, and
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
  const fill = tiles.length ? 24 : most;
  for (const [title, year, path] of MAKERS) {
    if (tiles.length >= fill) break;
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
  const [{ geo, columns }] = useState(() => wallOf(entries, films, Array.isArray(favourites) ? favourites : []));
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
      { duration: ROLL + SQUEEZE, easing: 'cubic-bezier(0.25, 0.1, 0.9, 0.3)', fill: 'forwards' }));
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

  // Where it settles: onto the start page's big name, or (the stats have none) its four letters onto
  // the header's, the rest fading on the way. It lands exactly, then the page's own one shows.
  useEffect(() => {
    if (phase !== 'out') return undefined;
    const own = name.current.getBoundingClientRect(), cx = own.left + own.width / 2, cy = own.top + own.height / 2;
    const big = document.querySelector('.masthead .lockup')?.getBoundingClientRect();
    const word = name.current.querySelector('.lockup-word')?.getBoundingClientRect();
    const corner = document.querySelector('.topbar .brand-word')?.getBoundingClientRect();
    if (big?.width) {
      setFly({ x: big.left + big.width / 2 - cx, y: big.top + big.height / 2 - cy, scale: big.width / own.width });
    } else if (corner?.width && word?.width) {
      // It turns about the middle of the whole name, so the word's own middle is moved onto the header's.
      const scale = corner.width / word.width;
      setFly({ x: corner.left + corner.width / 2 - cx - scale * (word.left + word.width / 2 - cx),
        y: corner.top + corner.height / 2 - cy - scale * (word.top + word.height / 2 - cy), scale, word: true });
    } else {
      setFly({ x: 0, y: 0, scale: 1.12, gone: true });        // nowhere to go: it fades into the page
    }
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
        <div ref={name} className={`intro-lockup${fly?.word ? ' to-word' : ''}`} style={fly ? { transform: `translate(${fly.x}px, ${fly.y}px) scale(${fly.scale})`, opacity: fly.gone ? 0 : undefined } : undefined}>
          {shown && <Lockup />}
        </div>
        {shown && count > 1 && <p className="intro-count">{count.toLocaleString('en-IN')} films. 4 letters.</p>}
      </div>
      <div className="intro-skip">Tap to skip</div>
    </div>
  );
}
