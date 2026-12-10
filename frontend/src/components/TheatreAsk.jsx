import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { Poster } from './ui.jsx';
import { isTheatre, theatreUnknown, wasShowing } from '../lib/diary.js';
import { dayLabel, plural } from '../lib/format.js';
import { lockScroll } from '../lib/scrollLock.js';

/** A title as typed: no case, no accents. */
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A watch to tap. It's dealt in like a card, and lifts with a popcorn when picked. */
function Card({ entry, film, order, picked, onPick }) {
  return (
    <motion.button className={`ask-card ${picked ? 'picked' : ''}`} aria-pressed={picked} onClick={onPick}
      initial={{ opacity: 0, y: 90, rotate: order % 2 ? 9 : -9 }} animate={{ opacity: 1, y: 0, rotate: 0 }} whileTap={{ scale: 0.93 }}
      transition={{ delay: Math.min(order, 14) * 0.045, type: 'spring', stiffness: 240, damping: 22 }}>
      <motion.span className="ask-art" animate={{ scale: picked ? 1.03 : 1 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }}>
        <Poster path={film?.poster_path} name={entry.title} size="w185" />
        <AnimatePresence>
          {picked && (
            <motion.i key="popcorn" aria-hidden="true" initial={{ scale: 0, y: -20, rotate: -70 }} animate={{ scale: 1, y: 0, rotate: 0 }} exit={{ scale: 0, opacity: 0, transition: { duration: 0.14 } }}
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
 * Which of these were in a theatre? A tap marks one, another tap takes it off.
 *
 *   entries                  the watches to show, oldest first
 *   mark                     opened from Mark visits, and what they are ('Your 2026 watches'). Without
 *                            it, they're the new ones a sync brought in: Letterboxd's feed has no tags.
 *   onSave(picked, shown)    their ids: the ones picked, and all of them
 *   onClose()                closed without saving: Mark visits only. The new ones a sync brought in
 *                            are answered however it's closed (nothing tapped: none of them), so
 *                            they aren't left waiting as "new".
 */
export default function TheatreAsk({ entries, films, country, mark, onSave, onClose }) {
  const [shown] = useState(() => [...entries].reverse());         // what's on screen doesn't change under a finger
  const [was] = useState(() => new Set(shown.filter(isTheatre).map(e => e.id)));
  const [picked, setPicked] = useState(() => new Set(was));
  const dialog = useRef(null), close = useRef(null);
  // What still wants an answer first: new ones from Letterboxd's feed (the "3 new" on Mark visits),
  // then the ones still playing in theatres the day you watched them (the likely ones), then the
  // rest. The ones already marked go last, there to unmark. Settled as it opens: nothing moves under a finger.
  const groups = useMemo(() => {
    const fresh = mark ? new Set(theatreUnknown(shown).map(e => e.id)) : new Set();
    const asked = shown.filter(e => fresh.has(e.id)), open = shown.filter(e => !fresh.has(e.id) && !was.has(e.id));
    const showing = open.filter(e => wasShowing(e, films[e.filmKey], country)), rest = open.filter(e => !showing.includes(e));
    const done = shown.filter(e => was.has(e.id));
    return [['New from Letterboxd', asked], ['Playing in theatres when you watched', showing],
      [asked.length || showing.length || done.length ? 'The rest' : '', rest], ['Already marked', done]].filter(([, list]) => list.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  // A long list gets a search, to find the one you mean without scrolling through the year.
  const [q, setQ] = useState('');
  const want = plain(q.trim());
  const found = want ? groups.map(([title, list]) => [title, list.filter(e => plain(e.title).includes(want))]).filter(([, list]) => list.length) : groups;

  useEffect(() => {
    dialog.current.focus({ preventScroll: true });
    const key = (e) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', key);
    const unlock = lockScroll();
    return () => { window.removeEventListener('keydown', key); unlock(); };
  }, []);

  const toggle = (id) => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const one = shown.length === 1;
  const added = [...picked].filter(id => !was.has(id)).length, dropped = [...was].filter(id => !picked.has(id)).length;
  const label = added && !dropped ? `Save ${plural(added, 'theatre visit', 'theatre visits')}` : added || dropped ? 'Save changes'
    : mark ? 'Done' : one ? 'No, at home' : 'None of them';
  const save = () => onSave([...picked], shown.map(e => e.id));
  const leave = mark ? onClose : save;
  close.current = leave;
  let order = 0;
  return (
    <motion.div className="modal-backdrop ask-backdrop" onClick={leave} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div ref={dialog} tabIndex={-1} className="modal ask" role="dialog" aria-modal="true" aria-labelledby="ask-title" onClick={e => e.stopPropagation()}
        initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 280, damping: 30 }}>
        <div className="ask-head">
          <div>
            <h2 id="ask-title">{mark ? 'Which were in a theatre?' : one ? 'Was this in a theatre?' : 'Any of these in a theatre?'}</h2>
            <p>{mark ? `${mark}. Tap to mark or unmark.` : one ? 'New in your diary. Tap it if you saw it on the big screen.' : 'New in your diary. Tap the ones you saw on the big screen.'}</p>
          </div>
          <button className="icon-btn" onClick={leave} aria-label="Close"><X size={18} /></button>
        </div>
        {shown.length > 12 && (
          <label className="field ask-search">
            <Search size={16} style={{ color: 'var(--text2)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a film" aria-label="Find a film" />
            {q && <button className="field-clear" onClick={() => setQ('')} aria-label="Clear search"><X size={15} /></button>}
          </label>
        )}
        <div className="ask-list">
          {!found.length && <p className="ask-none">No film called “{q.trim()}” here.</p>}
          {found.map(([title, list]) => (
            <section key={title}>
              {title && <h3>{title}</h3>}
              <div className="ask-cards">{list.map(e => <Card key={e.id} entry={e} film={films[e.filmKey]} order={order++} picked={picked.has(e.id)} onPick={() => toggle(e.id)} />)}</div>
            </section>
          ))}
        </div>
        <div className="ask-foot">
          {mark && <button className="btn btn-ghost" onClick={onClose}>Cancel</button>}
          <button className="btn btn-primary" onClick={save}>{label}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}
