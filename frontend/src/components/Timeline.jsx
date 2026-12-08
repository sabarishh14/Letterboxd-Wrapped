import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsUpDown } from 'lucide-react';

const LINE = 96;         // px from the top of the window (under the top bar) where a heading counts as reached
const REST = 1400;       // ms a phone keeps the handle in sight after scrolling
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

/**
 * The list's months (or years) as a chain down the side of the window. It follows the scroll; a click
 * or a drag on it goes straight there. A phone shows only its handle, and only while scrolling.
 *
 *   stops      [{key, label, short, year, count}], as they come in the list
 *   reveal(i)  draws the list as far as stop i and gives its heading
 */
export default function Timeline({ stops, reveal }) {
  const last = stops.length - 1;
  const rail = useRef(null), drag = useRef(null), frame = useRef(0), pinned = useRef(null), rest = useRef(0), along = useRef(0), slow = useRef(false), later = useRef(0);
  const [at, setAt] = useState(0);
  const [over, setOver] = useState(null);        // the stop under the mouse
  const [dragging, setDragging] = useState(false);
  const [awake, setAwake] = useState(false);
  const [room, setRoom] = useState(() => window.innerHeight - 190);

  const place = useCallback((p) => {
    along.current = p;
    rail.current?.style.setProperty('--at', p / last);
    setAt(Math.floor(p + 0.001));
  }, [last]);

  // Where the scroll is: which heading was passed last, and how far into its films.
  const read = useCallback(() => {
    if (drag.current) return;
    // Near the end of the page the last few headings can't reach the top: stay on the one picked.
    if (pinned.current != null && Math.abs(window.scrollY - pinned.current) < 3) return;
    pinned.current = null;
    const heads = [...document.querySelectorAll('.films-month')].map(h => h.getBoundingClientRect().top);
    if (!heads.length) return;
    const page = document.documentElement;
    const atEnd = heads.length === stops.length && window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 3;
    let i = -1;
    while (i + 1 < heads.length && heads[i + 1] <= LINE) i++;
    const end = heads[i + 1] ?? document.querySelector('.films-grid').getBoundingClientRect().bottom;
    place(atEnd ? last : i < 0 ? 0 : Math.min(last, i + clamp((LINE - heads[i]) / (end - heads[i]), 0, 1)));
  }, [stops, last, place]);

  useLayoutEffect(() => { pinned.current = null; read(); }, [read]);
  useEffect(() => {
    let waiting = 0;
    const scrolled = () => {
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(read);
      setAwake(window.scrollY > 80);
      clearTimeout(rest.current);
      rest.current = setTimeout(() => setAwake(false), REST);
    };
    const resized = () => { setRoom(window.innerHeight - 190); read(); };
    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('resize', resized);
    return () => {
      window.removeEventListener('scroll', scrolled);
      window.removeEventListener('resize', resized);
      cancelAnimationFrame(waiting);
      clearTimeout(rest.current);
    };
  }, [read]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); clearTimeout(later.current); }, []);

  const go = (i) => {
    const began = performance.now();
    if (i === 0) window.scrollTo({ top: 0, behavior: 'instant' });
    else reveal(i)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    pinned.current = window.scrollY;
    slow.current = performance.now() - began > 60;
  };
  const spot = (y) => {
    const box = rail.current.getBoundingClientRect();
    return clamp((y - box.top - rail.current.clientTop) / rail.current.clientHeight, 0, 1) * last;
  };
  const move = (e) => {
    if (!drag.current) { if (e.pointerType === 'mouse') setOver(Math.round(spot(e.clientY))); return; }
    const p = spot(e.clientY - drag.current.grip), i = Math.round(p);
    rail.current.style.setProperty('--at', p / last);
    if (i === drag.current.i) return;
    drag.current.i = i;
    drag.current.moved = true;
    setAt(i);
    navigator.vibrate?.(4);                      // a small tick for each link, where a phone allows it
    // The page keeps up with the finger; thousands of films on a slow phone can't, and wait for it to pause.
    cancelAnimationFrame(frame.current);
    clearTimeout(later.current);
    if (slow.current) later.current = setTimeout(() => go(i), 130);
    else frame.current = requestAnimationFrame(() => go(i));
  };
  const press = (e) => {
    if (e.button) return;
    e.preventDefault();
    const handle = e.target.closest('.timeline-handle')?.getBoundingClientRect();
    // Picked up by the handle, it doesn't jump to the finger.
    drag.current = { moved: false, i: handle ? Math.round(along.current) : -1, grip: handle ? e.clientY - (handle.top + handle.height / 2) : 0 };
    rail.current.setPointerCapture(e.pointerId);
    setDragging(true);
    setOver(null);
    move(e);
  };
  const release = () => {
    if (!drag.current) return;
    const { i, moved } = drag.current;
    drag.current = null;
    setDragging(false);
    cancelAnimationFrame(frame.current);
    clearTimeout(later.current);
    if (moved) { place(i); go(i); } else read();
    clearTimeout(rest.current);
    rest.current = setTimeout(() => setAwake(false), REST);
  };
  const keys = (e) => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: last }[e.key];
    if (to == null) return;
    e.preventDefault();
    go(clamp(to, 0, last));
    place(clamp(to, 0, last));
  };

  // Every month named when there's room for it, else only the years.
  const gap = Math.min(44, room / last);
  const years = new Set(stops.map(s => s.year)).size > 1;
  let named = -Infinity;
  const names = stops.map((s, i) => {
    const newYear = years && s.year !== stops[i - 1]?.year;
    if (!(newYear || gap >= 20) || (i - named) * gap < 16) return null;
    named = i;
    return newYear ? s.year : s.short;
  });
  const told = dragging ? at : over;
  return createPortal(
    <div ref={rail} className={`timeline ${dragging ? 'dragging' : ''} ${awake ? 'awake' : ''}`} style={{ height: gap * last }}
         role="slider" tabIndex={0} aria-orientation="vertical" aria-label="Jump to a month" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={stops[at]?.label}
         onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onPointerLeave={() => setOver(null)} onKeyDown={keys}>
      {stops.map((s, i) => (
        <span key={s.key} className={`timeline-stop ${i === at ? 'here' : ''} ${i === over ? 'over' : ''} ${names[i] ? 'named' : ''}`} style={{ top: `${(i / last) * 100}%` }}>
          {names[i] && <small>{names[i]}</small>}<i />
        </span>
      ))}
      <b className="timeline-handle"><ChevronsUpDown size={18} /></b>
      {told != null && stops[told] && (
        <div className="timeline-tip" style={{ top: dragging ? 'calc(var(--at) * 100%)' : `${(told / last) * 100}%` }}>{stops[told].label}<span>{stops[told].count}</span></div>
      )}
    </div>,
    document.body,
  );
}
