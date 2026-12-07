import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

const MOST = 100;        // rows drawn at once: a diary has thousands of actors, so search finds the rest
const LONG = 12;         // a list longer than this gets a search

/**
 * A list to pick from, in the app's own colours: under its button on a computer, a sheet from the
 * bottom on a phone. Several can be ticked, unless it's `single`.
 *
 *   choices()     → [{value, text, count}], only asked for while it's open
 *   picked        the ticked values
 *   shown         what the button says instead of its label
 *   children      anything to put above the list
 */
export default function Dropdown({ label, icon, picked = [], shown, choices, onChange, single = false, children }) {
  const [open, setOpen] = useState(null);        // {sheet, right, first: what was ticked when it opened}
  const [q, setQ] = useState('');
  const box = useRef(null), pop = useRef(null), button = useRef(null);

  const close = (focus = true) => { setOpen(null); setQ(''); if (focus) button.current?.focus({ preventScroll: true }); };
  const toggle = () => {
    if (open) { close(); return; }
    const { left } = button.current.getBoundingClientRect();
    setOpen({ sheet: window.matchMedia('(max-width: 640px)').matches, right: left > window.innerWidth - 300, first: picked });
  };

  useEffect(() => {
    if (!open) return undefined;
    // The search if there is one (not on a phone, where the keyboard would cover the list), else what's ticked.
    const row = pop.current.querySelector('[aria-selected="true"]') || pop.current.querySelector('[role="option"]');
    ((!open.sheet && pop.current.querySelector('input')) || row)?.focus();
    if (open.sheet) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
    const away = (e) => { if (!box.current?.contains(e.target)) close(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  // In a long list, what was ticked comes first, so it can be found again.
  const all = useMemo(() => {
    const list = open ? choices() : [];
    const first = (c) => open.first.includes(c.value);
    return list.length > LONG ? [...list.filter(first), ...list.filter(c => !first(c))] : list;
  }, [open, choices]);
  const found = q.trim() ? all.filter(c => c.text.toLowerCase().includes(q.trim().toLowerCase())) : all;

  const pick = (value) => {
    if (single) { onChange([value]); close(); return; }
    const next = picked.includes(value) ? picked.filter(v => v !== value) : [...picked, value];
    onChange(next);
    if (q) { setQ(''); setOpen({ ...open, first: next }); }                // found by typing: ready to look for another
  };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const rows = [...pop.current.querySelectorAll('[role="option"]')];
    const at = rows.indexOf(document.activeElement);
    rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  const leave = (e) => { if (!open.sheet && e.relatedTarget && !box.current?.contains(e.relatedTarget)) close(false); };

  const list = open && (
    <div ref={pop} className={`dd-pop ${open.sheet ? 'sheet' : ''} ${open.right ? 'right' : ''}`} onKeyDown={keys} onBlur={leave} onClick={e => e.stopPropagation()}>
      {(open.sheet || !single) && (
        <div className="dd-head">
          <b>{open.sheet ? label : picked.length ? `${picked.length} picked` : 'Pick one or more'}</b>
          {!single && picked.length > 0 && <button onClick={() => onChange([])}>Clear</button>}
          {open.sheet && <button className="dd-done" onClick={() => close()}>Done</button>}
        </div>
      )}
      {children}
      {(all.length > LONG || q) && (
        <label className="dd-search">
          <Search size={14} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={`Find in ${all.length.toLocaleString('en-IN')}`} aria-label={`Search ${label}`} />
        </label>
      )}
      <div className="dd-list" role="listbox" aria-label={label} aria-multiselectable={!single}>
        {found.slice(0, MOST).map(c => {
          const ticked = picked.includes(c.value);
          return (
            <button key={c.value} role="option" aria-selected={ticked} onClick={() => pick(c.value)}>
              {!single && <i className="dd-tick">{ticked && <Check size={12} strokeWidth={3.5} />}</i>}
              <span>{c.text}</span>
              {c.count != null && <small>{c.count.toLocaleString('en-IN')}</small>}
              {single && ticked && <Check size={15} />}
            </button>
          );
        })}
        {found.length === 0 && <p>Nothing here.</p>}
        {found.length > MOST && <p>{(found.length - MOST).toLocaleString('en-IN')} more. Type to find them.</p>}
      </div>
    </div>
  );
  return (
    <div className="dd" ref={box}>
      <button ref={button} className={`dd-btn ${!single && picked.length ? 'active' : ''}`} onClick={toggle}
              aria-haspopup="listbox" aria-expanded={!!open} aria-label={shown ? `${label}: ${shown}` : label}>
        {icon}<span>{shown || label}</span><ChevronDown size={15} className="dd-arrow" />
      </button>
      {open && (open.sheet ? createPortal(<div className="dd-backdrop" onClick={() => close()}>{list}</div>, document.body) : list)}
    </div>
  );
}
