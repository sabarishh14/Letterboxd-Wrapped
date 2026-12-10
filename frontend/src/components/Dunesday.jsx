import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { OPENS, SIDES, pollOn, usePoll, vote } from '../lib/poll.js';
import { startOrb } from '../lib/orb.js';

// Doomsday or Dune: the poll, with its little world that turns to the side you point at and splits
// where the votes do. In full on the stats page; `compact` in the card shown while films load.

const NAMES = { doomsday: ['Doomsday', 'Avengers: Doomsday'], dune: ['Dune', 'Dune: Part Three'] };
const LEAN = { doomsday: -1, dune: 1 };

/** The orb. Its canvas is made here, so showing it again gets a fresh one. Without WebGL, a flat circle. */
function Orb({ view }) {
  const box = useRef(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'orb-canvas';
    box.current.appendChild(canvas);
    const stop = startOrb(canvas, () => view.current);
    if (!stop) {
      canvas.remove();
      setFlat(true);
      return undefined;
    }
    return () => { stop(); canvas.remove(); };
  }, [view]);
  return <div ref={box} className={`orb ${flat ? 'flat' : ''}`} aria-hidden="true" />;
}

function Poll({ compact }) {
  const { side, counts, failed } = usePoll();
  const [hover, setHover] = useState(null);
  const [recent, setRecent] = useState(null);       // just picked: the world turns to it for a moment
  const [pulse, setPulse] = useState(0);
  // Picked already (before this page showed): no need for the whole card, a strip will do. Picked
  // here, it stays as it is, to see the split come in.
  const [slim] = useState(() => !compact && Boolean(side));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!recent) return undefined;
    const id = setTimeout(() => setRecent(null), 2600);
    return () => clearTimeout(id);
  }, [recent, pulse]);

  const total = counts ? counts.doomsday + counts.dune : 0;
  // The split shows once you've picked, so it doesn't sway the pick.
  const split = Boolean(side && total);
  const doom = split ? Math.round((100 * counts.doomsday) / total) : 50;
  const pct = { doomsday: doom, dune: 100 - doom };
  const face = hover || recent;
  const view = useRef(null);
  view.current = { share: split ? counts.doomsday / total : 0.5, lean: face ? LEAN[face] : 0, pulse, side: side ? LEAN[side] : 0 };

  const pick = (s) => {
    if (s !== side) { vote(s); setPulse(p => p + 1); }
    setRecent(s);
  };
  const votes = `${total.toLocaleString('en-IN')} ${total === 1 ? 'vote' : 'votes'}`;
  const note = failed ? 'That vote didn’t go through. Try again.'
    : side ? (total ? `${votes} · tap the other to switch` : 'Tap the other to switch')
      : total ? `${votes} so far. Pick one to see the split.` : 'Pick one to see how everyone’s voting.';

  const head = (
    <>
      <span className="dunesday-eyebrow">{compact ? 'While you wait' : 'Dunesday · 18 Dec'}</span>
      <h3 className="dunesday-q">Doomsday or Dune?</h3>
    </>
  );
  const picks = (
    <div className="dunesday-picks" role="group" aria-label="Doomsday or Dune">
      {SIDES.map(s => (
        <motion.button key={s} type="button" className={`dunesday-pick ${s} ${side === s ? 'mine' : ''}`} aria-pressed={side === s}
          aria-label={`${NAMES[s][1]}${split ? `, ${pct[s]}%` : ''}`} whileTap={{ scale: 0.95 }} onClick={() => pick(s)}
          onPointerEnter={() => setHover(s)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(s)} onBlur={() => setHover(null)}>
          {side === s && <Check size={15} strokeWidth={3} />}
          <span>{NAMES[s][0]}</span>
          {split && <b>{pct[s]}%</b>}
        </motion.button>
      ))}
    </div>
  );
  const bar = split && (
    <div className="dunesday-split" aria-hidden="true">
      <motion.span className="doomsday" initial={{ width: '50%' }} animate={{ width: `${(100 * counts.doomsday) / total}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      <span className="dune" />
    </div>
  );
  const rest = <>{picks}{bar}<p className="dunesday-note" role="status">{note}</p></>;

  if (slim && side) {
    // One row, the world still in it; tapped, it opens to the split and the switch.
    return (
      <div className={`dunesday slim voted ${open ? 'open' : ''}`}>
        <div className="dunesday-row">
          <Orb view={view} />
          <button type="button" className="dunesday-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            <span className="dunesday-toggle-text">
              <span className="dunesday-eyebrow">Dunesday · 18 Dec</span>
              <span className="dunesday-mine">
                {failed ? 'That vote didn’t go through. Try again.'
                  : <>You picked <b>{NAMES[side][0]}</b>{split && ` · ${pct[side]}%`}{total > 0 && <span className="dunesday-votes"> · {votes}</span>}</>}
              </span>
            </span>
            <ChevronDown size={18} className="chev" />
          </button>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="more" className="dunesday-more" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
              <div className="dunesday-more-in">{rest}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
  if (compact) {
    return (
      <div className={`dunesday compact ${side ? 'voted' : ''}`}>
        <div className="dunesday-head"><Orb view={view} /><div>{head}</div></div>
        {rest}
      </div>
    );
  }
  return (
    <div className={`dunesday ${side ? 'voted' : ''}`}>
      <Orb view={view} />
      <div className="dunesday-body">
        {head}
        <p className="dunesday-sub">{new Date() >= OPENS ? 'Both out now.' : 'Both open on 18 December.'} Pick your side.</p>
        {rest}
      </div>
    </div>
  );
}

/** The poll, until it's over (lib/poll.js). */
export default function Dunesday({ compact = false }) {
  return pollOn() ? <Poll compact={compact} /> : null;
}
