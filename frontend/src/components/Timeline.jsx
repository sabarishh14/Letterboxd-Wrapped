import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { lockScroll } from '../lib/scrollLock.js';

const GAP = 16;          // px between this heading and the films
const SMALL_GAP = 10;    // the same on a phone, where there's already some below the line
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const films = () => document.querySelector('.films-grid');
const isSmall = () => window.matchMedia('(max-width: 760px)').matches;

/** Every month to pick from, by year, in a sheet from the bottom. */
function MonthSheet({ stops, at, onPick, onClose }) {
  const box = useRef(null);
  useEffect(() => {
    const unlock = lockScroll();
    const here = box.current.querySelector('[aria-current]');
    here?.scrollIntoView({ block: 'center' });
    here?.focus({ preventScroll: true });
    return unlock;
  }, []);
  const months = stops[0].label !== stops[0].year;
  const groups = [];
  stops.forEach((s, i) => {
    if (!groups.length || (months && groups.at(-1).year !== s.year)) groups.push({ year: s.year, list: [] });
    groups.at(-1).list.push([s, i]);
  });
  return createPortal(
    <div className="dd-backdrop" onClick={onClose}>
      <div ref={box} className="dd-pop sheet" role="dialog" aria-modal="true" aria-label={months ? 'Go to a month' : 'Go to a year'} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
        <div className="dd-head"><b>{months ? 'Go to a month' : 'Go to a year'}</b><button className="dd-done" onClick={onClose}>Close</button></div>
        <div className="month-sheet">
          {groups.map(g => (
            <section key={g.year}>
              {months && <h4>{g.year}</h4>}
              <div>{g.list.map(([s, i]) => <button key={s.key} aria-current={i === at || undefined} aria-label={`${s.label}, ${s.count}`} onClick={() => onPick(i)}>{s.short}<small>{s.count}</small></button>)}</div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The heading of the month (or year) being looked at, which stays under the top bar, with all the others
 * as a chain along its line. The chain follows the scroll; a tap or a slide along it goes straight there,
 * and the heading says where that is. It keeps to its own row, so nothing floats over the films.
 * A phone has no room for the links: there it's a plain line, a slide anywhere on the heading moves along
 * it, and a tap lists the months.
 *
 *   stops      [{key, label, short, year, count}], as they come in the list
 *   reveal(i)  draws the list as far as stop i and gives its heading; the first one's is this one
 *   tools      a button for the end of the row, there once it's under the top bar
 *   handle     a ref given {at, jump(i), stuck(), under()}
 * With a single stop (a list that isn't by month) it's only a heading.
 */
export default function Timeline({ stops, reveal, tools, handle }) {
  const last = stops.length - 1;
  const bar = useRef(null), rail = useRef(null), drag = useRef(null), frame = useRef(0), pinned = useRef(null), along = useRef(0), slow = useRef(false), later = useRef(0), top = useRef(0);
  const [at, setAt] = useState(0);
  const [over, setOver] = useState(null);        // the stop under the mouse
  const [dragging, setDragging] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [room, setRoom] = useState(0);
  const [small, setSmall] = useState(isSmall);
  const [open, setOpen] = useState(false);
  const slid = useRef(false);

  const place = useCallback((p) => {
    along.current = p;
    rail.current?.style.setProperty('--at', last ? p / last : 0);
    setAt(Math.floor(p + 0.001));
  }, [last]);

  // Where this heading ends once it's under the top bar, and the films begin.
  const under = () => top.current + bar.current.offsetHeight;

  const isStuck = () => bar.current.getBoundingClientRect().top <= top.current + 1 && window.scrollY > 0;

  // Where the scroll is: which heading went under this one last, and how far into its films.
  const read = useCallback(() => {
    if (!bar.current || !films()) return;
    setStuck(isStuck());
    if (drag.current?.live) return;
    // Near the end of the page the last few headings can't reach the top: stay on the one picked.
    if (pinned.current != null && Math.abs(window.scrollY - pinned.current) < 3) return;
    pinned.current = null;
    const grid = films().getBoundingClientRect(), line = under() + 2;
    const heads = [grid.top, ...[...films().querySelectorAll('.films-month')].map(h => h.getBoundingClientRect().bottom)];
    const atEnd = heads.length === stops.length && window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3;
    let i = -1;
    while (i + 1 < heads.length && heads[i + 1] <= line) i++;
    place(atEnd ? last : i < 0 ? 0 : Math.min(last, i + clamp((line - heads[i]) / ((heads[i + 1] ?? grid.bottom) - heads[i]), 0, 1)));
  }, [stops, last, place]);

  useLayoutEffect(() => {
    const topbar = document.querySelector('.topbar');
    const measure = () => {
      setSmall(isSmall());
      top.current = topbar?.getBoundingClientRect().height || 0;            // not rounded, or the films show through a gap
      bar.current.style.top = `${top.current}px`;
      setRoom(rail.current.clientWidth);
      read();
    };
    pinned.current = null;
    measure();
    let waiting = 0;
    const scrolled = () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(read); };
    const watch = new ResizeObserver(measure);
    watch.observe(rail.current);
    if (topbar) watch.observe(topbar);
    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('scroll', scrolled);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(waiting);
    };
  }, [read, small]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); clearTimeout(later.current); }, []);

  const go = (i) => {
    const began = performance.now();
    const box = (i ? reveal(i) : films())?.getBoundingClientRect();
    if (!box) return;
    const to = window.scrollY + (i ? box.bottom : box.top - (small ? SMALL_GAP : GAP)) - under();
    if (i || window.scrollY > to) window.scrollTo({ top: to, behavior: 'instant' });
    pinned.current = window.scrollY;
    slow.current = performance.now() - began > 60;
  };
  const spot = (x) => {
    const box = rail.current.getBoundingClientRect();
    return clamp((x - box.left) / box.width, 0, 1) * last;
  };
  // On a phone a slide starts from the month in sight, wherever the finger is, and can reach both ends.
  const slide = (x) => {
    const box = rail.current.getBoundingClientRect(), { x: start, from } = drag.current, by = x - start;
    return clamp(by > 0 ? from + (by / Math.max(90, box.right - start)) * (last - from) : from + (by / Math.max(90, start - box.left)) * from, 0, last);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) { if (e.pointerType === 'mouse' && !small) setOver(Math.round(spot(e.clientX))); return; }
    if (!d.live) {                                // a finger may only be starting to scroll the page
      const across = Math.abs(e.clientX - d.x);
      if (across < 6 || across < Math.abs(e.clientY - d.y)) return;
      d.live = slid.current = true;
      bar.current.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    const p = small ? slide(e.clientX) : spot(e.clientX - d.grip), i = small ? Math.floor(p + 0.001) : Math.round(p);
    rail.current.style.setProperty('--at', p / last);
    if (i === d.i) return;
    d.i = i;
    d.moved = true;
    setAt(i);
    if (e.pointerType !== 'mouse') navigator.vibrate?.(4);                   // a small tick for each link, where a phone allows it
    // The page keeps up with the finger; thousands of films on a slow phone can't, and wait for it to pause.
    cancelAnimationFrame(frame.current);
    clearTimeout(later.current);
    if (slow.current) later.current = setTimeout(() => go(i), 130);
    else frame.current = requestAnimationFrame(() => go(i));
  };
  const press = (e) => {
    if (e.button) return;
    slid.current = false;
    if (small) {
      drag.current = { live: false, moved: false, x: e.clientX, y: e.clientY, i: at, from: along.current };
      return;
    }
    const handle = e.target.closest('.timeline-handle')?.getBoundingClientRect();
    // Picked up by the handle, it doesn't jump to the finger.
    drag.current = { live: false, moved: false, x: e.clientX, y: e.clientY, i: handle ? Math.round(along.current) : -1, grip: handle ? e.clientX - (handle.left + handle.width / 2) : 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    setOver(null);
    if (e.pointerType !== 'mouse') return;
    e.preventDefault();
    drag.current.live = true;
    setDragging(true);
    move(e);
  };
  const release = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!small && !d.live && e.type === 'pointerup' && Math.abs(e.clientY - d.y) < 10) { d.live = true; move(e); }       // a tap
    drag.current = null;
    setDragging(false);
    cancelAnimationFrame(frame.current);
    clearTimeout(later.current);
    if (d.moved) { place(d.i); go(d.i); } else read();
  };
  const jump = (i) => { go(i); place(i); };
  const keys = (e) => {
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: last }[e.key];
    if (to == null) return;
    e.preventDefault();
    jump(clamp(to, 0, last));
  };

  // As many months named as there's room for; over several years, all of them or only the years.
  const gap = room / last;
  const years = new Set(stops.map(s => s.year)).size > 1;
  let named = -Infinity;
  const names = stops.map((s, i) => {
    const newYear = years && s.year !== stops[i - 1]?.year;
    if ((years && !newYear && gap < 27) || (i - named) * gap < (newYear && gap < 27 ? 34 : 24)) return null;
    named = i;
    return newYear ? s.year : s.short;
  });
  const now = stops[Math.min(at, last)];
  const hint = over != null && !dragging && !names[over] ? stops[over] : null;
  useLayoutEffect(() => { handle.current = { at: Math.min(at, last), jump, stuck: isStuck, under }; });
  useLayoutEffect(() => () => { handle.current = null; }, [handle]);
  const look = `timeline ${stuck ? 'stuck' : ''} ${dragging ? 'dragging' : ''} ${last ? '' : 'plain'}`;
  const touch = { onPointerDown: press, onPointerMove: move, onPointerUp: release, onPointerCancel: release, onPointerLeave: () => setOver(null) };
  const slider = { role: 'slider', tabIndex: 0, 'aria-label': 'Jump to a month', 'aria-valuemin': 0, 'aria-valuemax': last, 'aria-valuenow': Math.min(at, last), 'aria-valuetext': now.label, onKeyDown: keys };
  if (small) {
    return (
      <>
        <div ref={bar} className={`${look} small`} style={{ marginBottom: SMALL_GAP }} {...(last ? touch : {})} onClick={() => { if (last && !slid.current) setOpen(true); }}>
          <h3><button aria-haspopup="dialog" disabled={!last}>{now.label}<span>{now.count}</span>{last > 0 && <ChevronDown size={18} />}</button></h3>
          {tools}
          <div ref={rail} className="timeline-rail" {...(last ? slider : {})}><b className="timeline-handle" /></div>
        </div>
        {open && <MonthSheet stops={stops} at={at} onClose={() => setOpen(false)} onPick={i => { setOpen(false); jump(i); }} />}
      </>
    );
  }
  return (
    <div ref={bar} className={look} style={{ marginBottom: GAP }}>
      <h3>{now.label}<span>{now.count}</span></h3>
      <div className="timeline-touch" {...(last ? { ...slider, ...touch } : {})}>
        <div ref={rail} className={`timeline-rail ${gap < 6 ? 'dense' : ''}`}>
          {stops.map((s, i) => (
            <span key={s.key} className={`timeline-stop ${i === at ? 'here' : ''} ${i === over ? 'over' : ''} ${names[i] ? 'named' : ''}`} style={{ left: `${(i / last) * 100}%` }}>
              <i />{names[i] && !(hint && Math.abs(i - over) * gap < 64) && <small>{names[i]}</small>}
            </span>
          ))}
          <b className="timeline-handle" />
          {hint && <em className="timeline-hint" style={{ left: `clamp(50px, ${(over / last) * 100}%, 100% - 50px)` }}>{hint.label}</em>}
        </div>
      </div>
      {tools}
    </div>
  );
}
