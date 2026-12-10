import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { createBook } from '../lib/book3d.js';
import { OPENING, flipPlan } from '../lib/flipbook.js';
import { MONTHS_LONG, MONTHS_SHORT, dayLabel, plural, poster } from '../lib/format.js';

// The story's opening: a closed book. A tap opens it, and it turns through every film in the order
// watched, stopping where the favourites lift off the page. Everything that moves each frame is drawn
// or set by hand: React only hears about the book being opened.

const CLOTH = { lb: ['#7a1f2b', '#4d1019'], midnight: ['#2b2170', '#171040'], matinee: ['#8a2433', '#571420'] };
const PAPER = '#e6dcc8', INK = '#2a2320';
const PAGE = [480, 720];

const clamp = (n) => Math.max(0, Math.min(1, n));
const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
const out = (t) => 1 - (1 - t) ** 3;
const springy = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const mix = (a, b, t) => a + (b - a) * t;
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

function sheet(width, height, paint) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  paint(canvas.getContext('2d'), width, height);
  return canvas;
}

/** Text in the middle of x, in as many lines as it needs, smaller if a word is too wide. Returns where it ends. */
function write(c, text, x, y, { font, size, width, weight = 800, line = 1.15, space = 0 }) {
  let px = size;
  const set = () => { c.font = `${weight} ${px}px ${font}`; if ('letterSpacing' in c) c.letterSpacing = `${space * px}px`; };
  set();
  while (px > 12 && text.split(' ').some(word => c.measureText(word).width > width)) { px -= 2; set(); }
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (c.measureText(longer).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  // Spacing is added after the last letter too.
  lines.forEach((l, i) => c.fillText(l, x + (space * px) / 2, y + (i + 0.8) * px * line));
  return y + lines.length * px * line;
}

function star(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.42 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  c.fill();
}

/** The cover's gold: the frame, the year and the name. Painted twice, in gold and as a map of where it shines. */
function stamp(c, w, h, { year, username, font, plain }) {
  c.lineWidth = 5; c.strokeRect(38, 38, w - 76, h - 76);
  c.lineWidth = 2; c.strokeRect(52, 52, w - 104, h - 104);
  write(c, year === 'all' ? 'MY LIFE IN FILM' : 'MY YEAR IN FILM', w / 2, 112, { font, size: 30, width: w - 130, space: 0.2 });
  // Two lines as big as fit, in the middle of what's left.
  const lines = year === 'all' ? ['ALL', 'TIME'] : [year.slice(0, 2), year.slice(2)];
  c.font = `800 100px ${font}`;
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  const big = Math.min(300, ((w - 140) / Math.max(...lines.map(l => c.measureText(l).width))) * 100);
  lines.forEach((l, i) => write(c, l, w / 2, 468 + (i - 1) * big * 0.82, { font, size: big, width: w, line: 0.82 }));
  [-1, 0, 1].forEach(i => star(c, w / 2 + i * 46, h - 170, i ? 11 : 16));
  if (username) write(c, `@${username}`, w / 2, h - 132, { font: plain, size: 30, width: w - 150, weight: 700 });
}

function coverArt(words, [light, dark]) {
  const size = [640, 960];
  const cover = sheet(...size, (c, w, h) => {
    const back = c.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, light); back.addColorStop(1, dark);
    c.fillStyle = back; c.fillRect(0, 0, w, h);
    // The weave of the cloth, and the groove by the spine.
    for (let i = 0; i < w; i += 3) { c.fillStyle = `rgba(255,255,255,${0.018 + Math.random() * 0.03})`; c.fillRect(i, 0, 1, h); }
    for (let i = 0; i < h; i += 3) { c.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.06})`; c.fillRect(0, i, w, 1); }
    const groove = c.createLinearGradient(0, 0, 34, 0);
    [[0, 0], [0.45, 0.38], [0.75, 0.1], [1, 0]].forEach(([at, a]) => groove.addColorStop(at, `rgba(0,0,0,${a})`));
    c.fillStyle = groove; c.fillRect(0, 0, 34, h);
    const gold = c.createLinearGradient(0, 0, w, h);
    [[0, '#f7e3a6'], [0.35, '#d9ab52'], [0.6, '#f3d98f'], [1, '#bb8833']].forEach(([at, colour]) => gold.addColorStop(at, colour));
    c.fillStyle = c.strokeStyle = gold;
    stamp(c, w, h, words);
  });
  const foil = sheet(...size, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    c.fillStyle = c.strokeStyle = '#fff';
    stamp(c, w, h, words);
  });
  return { cover, foil };
}

const paper = (paint, back = PAPER) => sheet(...PAGE, (c, w, h) => { c.fillStyle = back; c.fillRect(0, 0, w, h); c.fillStyle = INK; paint(c, w, h); });

/** A film with no poster: its name on paper. */
const namePage = (film, font, plain) => paper((c, w, h) => {
  c.lineWidth = 2; c.strokeStyle = 'rgba(42,35,32,0.3)'; c.strokeRect(30, 30, w - 60, h - 60);
  const end = write(c, film.name, w / 2, h * 0.34, { font, size: 46, width: w - 110 });
  if (film.release_year) { c.globalAlpha = 0.6; write(c, String(film.release_year), w / 2, end + 14, { font: plain, size: 28, width: w, weight: 600 }); }
});

/**
 *   reel       the films, in the order watched
 *   own        they're all that year's films
 *   soFar      the year isn't over
 *   takeTap    a ref: a function here gets every tap first, and returns true if it used it
 *   stopped    paused, or held
 *   progress(0 to 1), onNext, play (undo a pause)
 */
export default function StoryBook({ reel, own, year, soFar, username, theme, takeTap, stopped, progress, onNext, play }) {
  const plan = useMemo(() => flipPlan(reel), [reel]);
  const [opened, setOpened] = useState(false);
  const holder = useRef(null), label = useRef(null), count = useRef(null), marks = useRef(null), caption = useRef(null), name = useRef(null), about = useRef(null);
  const now = useRef({});
  now.current = { ...now.current, stopped, progress, onNext, play };

  // The row under the book: the months, or the years if there aren't too many.
  const yearly = year === 'all';
  const steps = useMemo(() => (yearly ? [...new Set(reel.map(m => m.date.slice(0, 4)))] : MONTHS_SHORT), [reel, yearly]);

  // A layout effect, so that it's stopped before what it draws on is gone.
  useLayoutEffect(() => {
    const canvas = document.createElement('canvas');
    const view = holder.current;            // the ref is let go before this is cleaned up
    view.append(canvas);
    let book = null;
    try { book = createBook(canvas); } catch { /* no book, then */ }
    if (!book) { now.current.onNext(); return () => canvas.remove(); }

    const { films, leaves, stops, slow, length } = plan;
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif', plain = getComputedStyle(document.body).fontFamily;
    const cloth = CLOTH[theme] || CLOTH.midnight;
    const lastPage = 2 * leaves.length;                // always on the right
    const pages = new Map(), colours = new Map(), bitmaps = [], loading = new AbortController();
    let art = null, frame = 0, gone = false;

    // ── Posters: a few at a time in page order, put on the graphics card between frames.
    const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    dot.canvas.width = dot.canvas.height = 1;
    const queue = films.map((film, i) => ({ film, page: i + 1 }));
    const fetchNext = async () => {
      for (let job = queue.shift(); job && !gone; job = queue.shift()) {
        try {
          // "?page" keeps this apart from the copy the rest of the app has cached, which a canvas may not use.
          const answer = job.film.poster_path && await fetch(`${poster(job.film.poster_path, slow.has(job.page) ? 'w342' : 'w154')}?page`, { signal: loading.signal });
          if (!answer?.ok) throw new Error('No poster');
          bitmaps.push({ page: job.page, image: await createImageBitmap(await answer.blob()) });
        } catch {
          if (!gone) bitmaps.push({ page: job.page, image: namePage(job.film, font, plain) });
        }
      }
    };
    const place = ({ page, image }) => {
      if (pages.has(page)) { image.close?.(); return; }
      pages.set(page, book.texture(image));
      dot.drawImage(image, 0, 0, 1, 1);
      colours.set(page, [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map(c => c / 255));
      image.close?.();
    };
    /** A page to draw now, even if its poster hasn't come. */
    const pageAt = (i) => {
      if (!pages.has(i) && films[i - 1]) { pages.set(i, book.texture(namePage(films[i - 1], font, plain))); colours.set(i, [0.4, 0.37, 0.33]); }
      return pages.get(i);
    };

    const prepare = async () => {
      const faces = [`800 40px ${font}`, `700 40px ${plain}`, `600 40px ${plain}`].map(face => document.fonts?.load(face, '2026'));
      await Promise.race([Promise.allSettled(faces), new Promise(done => { setTimeout(done, 1200); })]);
      if (gone) return;
      const { cover, foil } = coverArt({ year, username, font, plain }, cloth);
      const inside = paper((c, w, h) => {
        c.fillStyle = cloth[0]; c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(247,227,166,0.16)';
        for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) star(c, (x + (y % 2 ? 0.5 : 0)) * 60, y * 60, 7);
        if (!username) return;
        c.fillStyle = PAPER; c.fillRect(70, h / 2 - 105, w - 140, 210);
        c.strokeStyle = cloth[0]; c.lineWidth = 3; c.strokeRect(82, h / 2 - 93, w - 164, 186);
        c.fillStyle = INK;
        write(c, 'This book belongs to', w / 2, h / 2 - 56, { font: plain, size: 25, width: w - 180, weight: 600 });
        write(c, `@${username}`, w / 2, h / 2 - 8, { font: plain, size: 42, width: w - 190 });
      });
      art = { cover: book.texture(cover), foil: book.texture(foil), inside: book.texture(inside), cloth: rgb(cloth[1]) };
      pages.set(0, book.texture(paper((c, w, h) => {
        const end = write(c, yearly ? 'All time' : year, w / 2, h * 0.3, { font, size: 104, width: w - 80 });
        star(c, w / 2, end + 34, 15);
        write(c, `${plural(reel.length, 'film', 'films')}${own ? ` released in ${year}` : ''}, in the order you watched them`, w / 2, end + 76, { font: plain, size: 29, width: w - 130, weight: 600, line: 1.35 });
      })));
      if (!films[lastPage - 2]) pages.set(lastPage - 1, book.texture(paper((c, w, h) => write(c, 'Fin.', w / 2, h * 0.43, { font, size: 62, width: w }))));
      pages.set(lastPage, book.texture(paper((c, w, h) => {
        star(c, w / 2, h * 0.29, 15);
        const end = write(c, yearly ? 'Your life in film' : `That ${soFar ? 'is' : 'was'} your ${year}`, w / 2, h * 0.34, { font, size: 58, width: w - 90 });
        if (soFar || yearly) { c.globalAlpha = 0.65; write(c, 'so far', w / 2, end + 8, { font: plain, size: 34, width: w, weight: 600 }); }
      })));
      for (let i = 0; i < 10; i++) fetchNext();
    };
    prepare();

    // ── How sharp: less if this phone can't keep up.
    let sharpness = Math.min(window.devicePixelRatio || 1, 2.5), seen = 0, spent = 0;
    const fit = () => book.resize(view.clientWidth, view.clientHeight, sharpness);
    const sizes = new ResizeObserver(fit);
    sizes.observe(view);
    fit();
    const keepUp = (dt) => {
      seen += 1; spent += dt;
      if (seen < 40) return;
      if (spent / seen > 23 && sharpness > 1) { sharpness = Math.max(1, sharpness * 0.75); fit(); }
      seen = spent = 0;
    };

    // ── The clock. idle: since it appeared. t: since it was opened; it waits for posters that aren't there yet.
    let idle = 0, t = null, last = 0, speed = 1, waited = 0, first = 0, stop = null, shown = '', step = -1, finished = false;
    let tilt = [0, 0];
    const mouse = { x: 0, y: 0 };
    const follow = (e) => {
      if (e.pointerType !== 'mouse') return;
      const box = view.getBoundingClientRect();
      mouse.x = Math.max(-1, Math.min(1, (e.clientX - box.left - box.width / 2) / box.width));
      mouse.y = Math.max(-1, Math.min(1, (e.clientY - box.top - box.height / 2) / box.height));
    };
    window.addEventListener('pointermove', follow);
    canvas.addEventListener('webglcontextlost', () => { if (!gone) now.current.onNext(); });

    takeTap.current = () => {
      if (t === null) {
        if (art) { t = 0; now.current.play(); setOpened(true); }
        return true;
      }
      return t < OPENING;             // a second tap while it opens doesn't skip it
    };

    const say = (film) => {
      const text = yearly ? film.date.slice(0, 4) : MONTHS_LONG[Number(film.date.slice(5, 7)) - 1];
      if (text !== shown) {
        label.current.textContent = text;
        label.current.animate([{ opacity: 0.2, transform: 'translateY(0.35em) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
        shown = text;
      }
      count.current.textContent = plural(film.nth, 'film', 'films');
      const at = yearly ? steps.indexOf(film.date.slice(0, 4)) : Number(film.date.slice(5, 7)) - 1;
      if (at !== step && marks.current) [...marks.current.children].forEach((el, i) => { el.className = i === at ? 'now' : i < at ? 'past' : ''; });
      step = at;
    };

    const tick = (time) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(50, time - (last || time));
      last = time;
      for (let i = 0; i < 3 && bitmaps.length; i++) place(bitmaps.shift());
      if (!art) return;
      const still = now.current.stopped && t !== null;
      if (!still) { keepUp(dt); idle += dt; }

      if (t !== null && !still) {
        while (first < leaves.length && leaves[first].start + leaves[first].ms <= t) first += 1;
        let ready = true;
        const soon = leaves.findIndex((l, i) => i >= first && l.start > t);
        if (t > OPENING - 400 && waited < 5000) for (let p = 2 * first; p <= Math.min(films.length, 2 * (soon < 0 ? leaves.length : soon) + 4); p++) ready &&= pages.has(p);
        if (!ready) waited += dt;
        speed += ((ready ? 1 : 0) - speed) * Math.min(1, dt / 90);
        t += dt * speed;
        now.current.progress(clamp(t / length));
        if (t >= length && !finished) { finished = true; now.current.onNext(); }
      }

      const at = t ?? 0;
      const open = smooth(clamp(at / OPENING));
      const air = [];
      let turned = first, landed = first;
      for (let k = first; k < leaves.length && leaves[k].start < at; k++) {
        const p = clamp((at - leaves[k].start) / leaves[k].ms);
        if (p >= 1 && !air.length) { turned += 1; landed += 1; continue; }
        turned += p;
        if (p > 0.5) landed += 1;
        air.push({ p, front: pageAt(2 * k), back: pageAt(2 * k + 1) });
      }
      const down = Math.floor(turned - air.reduce((a, l) => a + l.p, 0) + 1e-6);
      const leftPage = 2 * down - 1, rightPage = 2 * (down + air.length);

      stop = stops.find(s => at >= s.start && at < s.start + s.ms) || null;
      let lift = null;
      if (stop) {
        const since = at - stop.start, left = stop.ms - since;
        lift = { page: pageAt(stop.page), side: stop.page % 2 ? -1 : 1, t: Math.min(springy(clamp(since / 520)), out(clamp(left / 330))),
                 sway: Math.sin(since / 420) * 0.17, shine: mix(-0.5, 1.9, clamp((since - 260) / 800)), colour: colours.get(stop.page) || [0.5, 0.5, 0.5] };
      }
      const caught = stop && at - stop.start < stop.ms - 330 ? stop : null;
      if (caught !== now.current.caught) {
        now.current.caught = caught;
        if (caught) {
          name.current.textContent = caught.film.name;
          about.current.textContent = `${'★'.repeat(Math.floor(caught.film.rating))}${caught.film.rating % 1 ? '½' : ''}`;
          about.current.nextSibling.textContent = dayLabel(caught.film.date);
        }
        caption.current.classList.toggle('on', Boolean(caught));
      }
      if (t !== null) {
        const film = caught ? caught.film : films[Math.min(films.length, Math.max(1, 2 * landed)) - 1];
        if (film.nth !== now.current.nth) { now.current.nth = film.nth; say(film); }
      }

      // Shut, it floats in, turns a little from side to side and follows the mouse. Open, it lies still but not quite.
      const come = springy(clamp(idle / 1150)), shut = 1 - open, held = lift ? lift.t : 0;
      tilt = [mix(tilt[0], mouse.x, 0.07), mix(tilt[1], mouse.y, 0.07)];
      const breath = Math.sin(idle / 1300);
      const pose = {
        x: 0, y: shut * (0.02 + breath * 0.022 - (1 - come) * 2.2) + open * 0.02, z: Math.sin(Math.PI * open) * 0.35,
        lean: mix(-0.24 + Math.sin(idle / 1900) * 0.05 + tilt[1] * 0.16, -0.36 + Math.sin(idle / 2300) * 0.03 + held * 0.06, open),
        yaw: mix(-0.5 + Math.sin(idle / 1500) * 0.16 + tilt[0] * 0.4 - (1 - come) * 2.4, Math.sin(idle / 1700) * 0.05 + tilt[0] * 0.08, open),
        roll: mix(0.05, Math.sin(idle / 2600) * 0.012, open),
        scale: mix(1.3, 1, open) * (1 - held * 0.05),
      };
      // The light around the book is the pages' own colour, only stronger.
      const near = (page) => {
        const c = colours.get(page) || [0.3, 0.26, 0.22], grey = (c[0] + c[1] + c[2]) / 3;
        return c.map(x => clamp(grey + (x - grey) * 2));
      };
      [Math.max(1, leftPage), rightPage].forEach((page, side) => { const c = near(page); glow[side] = glow[side].map((x, i) => mix(x, c[i], 0.08)); });
      book.draw({
        open, pose, thick: thickness, turned: turned / leaves.length, art, lift, leaves: air, glow, glint: idle / 1500,
        left: down > 0 ? pageAt(leftPage) : null, right: pageAt(Math.min(lastPage, rightPage)),
      });
    };
    const thickness = 0.12 + Math.min(1, leaves.length / 100) * 0.1;        // more films, a thicker book
    const glow = [[0, 0, 0], [0, 0, 0]];
    frame = requestAnimationFrame(tick);

    return () => {
      gone = true;
      loading.abort();
      takeTap.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', follow);
      sizes.disconnect();
      bitmaps.forEach(b => b.image.close?.());
      book.dispose();
      canvas.remove();
    };
    // Once, for as long as it's on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  return (
    <div className={`book ${opened ? 'open' : ''}`}>
      <div className="book-view" ref={holder} aria-hidden="true" />
      <motion.div className="book-hint" initial={{ opacity: 0 }} animate={{ opacity: opened ? 0 : 1 }} transition={{ delay: opened ? 0 : 1, duration: opened ? 0.25 : 0.6 }}><span>Tap to open</span></motion.div>
      <div className="book-when"><b ref={label} /><span ref={count} /></div>
      {steps.length > 1 && steps.length <= 12 && <div className="book-marks" ref={marks} aria-hidden="true">{steps.map(s => <span key={s}>{yearly ? `’${s.slice(2)}` : s[0]}</span>)}</div>}
      <div className="book-film" ref={caption}><b ref={name} /><span><i ref={about} /><small /></span></div>
    </div>
  );
}
