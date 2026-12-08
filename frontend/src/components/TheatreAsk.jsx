import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Poster } from './ui.jsx';
import { wasShowing } from '../lib/diary.js';
import { dayLabel, plural } from '../lib/format.js';

/** A watch to tap. It's dealt in like a card, and lifts with a popcorn when picked. */
function Card({ entry, film, order, picked, onPick }) {
  return (
    <motion.button className={`ask-card ${picked ? 'picked' : ''}`} aria-pressed={picked} onClick={onPick}
      initial={{ opacity: 0, y: 90, rotate: order % 2 ? 9 : -9 }} animate={{ opacity: 1, y: 0, rotate: 0 }} whileTap={{ scale: 0.93 }}
      transition={{ delay: Math.min(order, 14) * 0.045, type: 'spring', stiffness: 240, damping: 22 }}>
      <motion.span className="ask-art" animate={{ y: picked ? -5 : 0, scale: picked ? 1.04 : 1 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }}>
        <Poster path={film?.poster_path} name={entry.title} size="w185" />
        <AnimatePresence>
          {picked && (
            <motion.i key="popcorn" aria-hidden="true" initial={{ scale: 0, y: -46, rotate: -70 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0, opacity: 0, transition: { duration: 0.14 } }}
              transition={{ type: 'spring', stiffness: 460, damping: 15 }}>🍿</motion.i>
          )}
        </AnimatePresence>
      </motion.span>
      <b>{entry.title}</b>
      <small>{dayLabel(entry.date)}</small>
    </motion.button>
  );
}

/**
 * Which of these were in a theatre? For the watches from Letterboxd's feed, which has no tags.
 *
 *   entries                  the watches to ask about, oldest first
 *   onSave(picked, asked)    their ids: the ones picked (maybe none), and all of them, now settled
 *   onLater()                closed without an answer
 */
export default function TheatreAsk({ entries, films, country, onSave, onLater }) {
  const [asked] = useState(() => [...entries].reverse());         // what's on screen doesn't change under a finger
  const [picked, setPicked] = useState(() => new Set());
  const dialog = useRef(null), later = useRef(onLater);
  later.current = onLater;
  // The ones that were in theatres at the time first: they're the likely ones.
  const groups = useMemo(() => {
    const showing = asked.filter(e => wasShowing(e, films[e.filmKey], country)), rest = asked.filter(e => !showing.includes(e));
    return [['In theatres at the time', showing], [showing.length ? 'The others' : '', rest]].filter(([, list]) => list.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  useEffect(() => {
    dialog.current.focus({ preventScroll: true });
    const key = (e) => { if (e.key === 'Escape') later.current(); };
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, []);

  const toggle = (id) => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  let order = 0;
  return (
    <motion.div className="modal-backdrop ask-backdrop" onClick={onLater} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div ref={dialog} tabIndex={-1} className="modal ask" role="dialog" aria-modal="true" aria-labelledby="ask-title" onClick={e => e.stopPropagation()}
        initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 280, damping: 30 }}>
        <div className="ask-head">
          <div>
            <h2 id="ask-title">{asked.length === 1 ? 'Was this in a theatre?' : 'Any of these in a theatre?'}</h2>
            <p>{asked.length === 1 ? 'Tap it if you saw it on the big screen.' : 'Tap the ones you saw on the big screen.'}</p>
          </div>
          <button className="icon-btn" onClick={onLater} aria-label="Ask me later"><X size={18} /></button>
        </div>
        <div className="ask-list">
          {groups.map(([title, list]) => (
            <section key={title}>
              {title && <h3>{title}</h3>}
              <div className="ask-cards">{list.map(e => <Card key={e.id} entry={e} film={films[e.filmKey]} order={order++} picked={picked.has(e.id)} onPick={() => toggle(e.id)} />)}</div>
            </section>
          ))}
        </div>
        <div className="ask-foot">
          <button className="btn btn-ghost" onClick={onLater}>Later</button>
          <button className="btn btn-primary" onClick={() => onSave([...picked], asked.map(e => e.id))}>{picked.size ? `Save ${plural(picked.size, 'theatre visit', 'theatre visits')}` : asked.length === 1 ? 'No, at home' : 'None of them'}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}
