import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { MONTHS_LONG, MONTHS_SHORT, WEEKDAYS_LONG, dayLabel, parseDay } from '../lib/format.js';

const LABELS = { from: 'From', to: 'To' };
const two = (n) => String(n).padStart(2, '0');
/** '2026-03' a number of months on (or back). */
const monthFrom = (month, by) => {
  const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
  return `${Math.floor(n / 12)}-${two((n % 12) + 1)}`;
};

/** A month to pick a day from, or a year to pick a month from. Days with a film have a dot. */
function Days({ from, to, end, watched, first, last, start, onPick }) {
  const [month, setMonth] = useState(start);
  const [months, setMonths] = useState(false);
  const grid = useRef(null);
  const year = month.slice(0, 4), m = Number(month.slice(5)) - 1;
  const low = first.slice(0, 7), high = last.slice(0, 7);
  const open = (next) => setMonth(next < low ? low : next > high ? high : next);
  const canGo = (by) => (months ? (by < 0 ? year > low.slice(0, 4) : year < high.slice(0, 4)) : by < 0 ? month > low : month < high);

  const blank = (parseDay(`${month}-01`).getDay() + 6) % 7;                  // Monday first
  const count = new Date(Number(year), m + 1, 0).getDate();
  const keys = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: months ? -3 : -7, ArrowDown: months ? 3 : 7 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...grid.current.querySelectorAll('button')];
    all[all.indexOf(document.activeElement) + by]?.focus();
  };
  return (
    <div className="days">
      <div className="days-nav">
        <button aria-label={months ? 'Year before' : 'Month before'} disabled={!canGo(-1)} onClick={() => open(monthFrom(month, months ? -12 : -1))}><ChevronLeft size={18} /></button>
        <button className="days-title" aria-expanded={months} onClick={() => setMonths(!months)}>{months ? year : `${MONTHS_LONG[m]} ${year}`}<ChevronDown size={15} /></button>
        <button aria-label={months ? 'Year after' : 'Month after'} disabled={!canGo(1)} onClick={() => open(monthFrom(month, months ? 12 : 1))}><ChevronRight size={18} /></button>
      </div>
      {months ? (
        <div ref={grid} className="days-months" onKeyDown={keys}>
          {MONTHS_SHORT.map((name, i) => {
            const key = `${year}-${two(i + 1)}`;
            return <button key={name} className={key === month ? 'here' : ''} disabled={key < low || key > high} onClick={() => { setMonth(key); setMonths(false); }}>{name}</button>;
          })}
        </div>
      ) : (
        <div ref={grid} className="days-grid" onKeyDown={keys}>
          {WEEKDAYS_LONG.map(name => <span key={name} aria-hidden="true">{name.slice(0, 2)}</span>)}
          {Array.from({ length: count }, (_, i) => {
            const day = `${month}-${two(i + 1)}`;
            const look = [day === from && 'first', day === to && 'last', from && to && day >= from && day <= to && 'between', watched.has(day) && 'watched'].filter(Boolean).join(' ');
            return (
              <button key={day} className={look} style={i ? undefined : { gridColumnStart: blank + 1 }} disabled={day < first || day > last}
                      aria-label={`${LABELS[end]} ${dayLabel(day)}`} aria-pressed={day === from || day === to} onClick={() => onPick(day)}><b>{i + 1}</b></button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * From and To, side by side, with one calendar for both: under them on a computer, a sheet from the
 * bottom on a phone. Picking the first day goes on to the last.
 *
 *   from, to       days ('2026-03-10'), or null
 *   watched        a Set of the days with a film; first and last are its ends
 *   year           the year to open on when neither day is picked
 *   onChange(from, to)
 */
export default function DateRange({ from, to, watched, first, last, year, onChange }) {
  const [open, setOpen] = useState(null);        // {end: 'from' or 'to', sheet}
  const box = useRef(null), pop = useRef(null), button = useRef(null);
  const close = () => { setOpen(null); button.current?.focus({ preventScroll: true }); };

  useEffect(() => {
    if (!open) return undefined;
    if (open.sheet) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [!open, open?.sheet]);
  // Up a little if it would go past the bottom of the window.
  useLayoutEffect(() => {
    if (!open) return;
    pop.current.focus({ preventScroll: true });
    if (!open.sheet) pop.current.style.marginTop = `${Math.min(0, window.innerHeight - 10 - pop.current.getBoundingClientRect().bottom)}px`;
  }, [!open]);

  const toggle = (end, e) => {
    button.current = e.currentTarget;
    setOpen(open?.end === end ? null : { end, sheet: window.matchMedia('(max-width: 640px)').matches });
  };
  const pick = (day) => {
    if (open.end === 'to' && (!from || day >= from)) { onChange(from, day); close(); return; }
    onChange(day, to && to >= day && open.end === 'from' ? to : null);       // a last day before the first starts again
    setOpen({ ...open, end: 'to' });
  };

  const start = () => {
    const day = (open.end === 'from' ? from || to : to || from) || (year ? `${year}-${open.end === 'from' ? '01-01' : '12-31'}` : last);
    return (day < first ? first : day > last ? last : day).slice(0, 7);
  };
  const picked = { from, to };
  const calendar = open && (
    <div ref={pop} tabIndex={-1} className={`dd-pop days-pop ${open.sheet ? 'sheet' : ''}`} role="dialog" aria-label="Days watched between" onClick={e => e.stopPropagation()}
         onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      {open.sheet && <div className="dd-head"><b>Dates</b>{(from || to) && <button onClick={() => { onChange(null, null); setOpen({ ...open, end: 'from' }); }}>Clear</button>}<button className="dd-done" onClick={close}>Done</button></div>}
      <div className="days-ends">
        {Object.entries(LABELS).map(([end, label]) => (
          <button key={end} aria-pressed={open.end === end} onClick={() => setOpen({ ...open, end })}><small>{label}</small>{picked[end] ? dayLabel(picked[end]) : 'Pick a day'}</button>
        ))}
      </div>
      <Days from={from} to={to} end={open.end} watched={watched} first={first} last={last} start={start()} onPick={pick} />
    </div>
  );
  return (
    <div className="dd dd-dates" ref={box}>
      {Object.entries(LABELS).map(([end, label]) => (
        <div key={end} className={`dd-btn ${picked[end] ? 'active' : ''} ${open?.end === end ? 'open' : ''}`}>
          <button className="dd-day" aria-haspopup="dialog" aria-expanded={open?.end === end} onClick={e => toggle(end, e)}>{picked[end] ? <><small>{label}</small> {dayLabel(picked[end])}</> : label}</button>
          {picked[end]
            ? <button className="dd-day-clear" aria-label={`Clear ${label.toLowerCase()} date`} onClick={() => onChange(end === 'from' ? null : from, end === 'to' ? null : to)}><X size={15} /></button>
            : <CalendarDays size={15} />}
        </div>
      ))}
      {open && (open.sheet ? createPortal(<div className="dd-backdrop" onClick={close}>{calendar}</div>, document.body) : calendar)}
    </div>
  );
}
