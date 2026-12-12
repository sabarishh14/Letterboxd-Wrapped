import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Plus, Search, Tag, X } from 'lucide-react';
import { Poster } from './ui.jsx';
import { isTheatre, otherTags, theatreUnknown, wasShowing } from '../lib/diary.js';
import { dayLabel, plural } from '../lib/format.js';
import { isTheatreTag } from '../lib/letterboxdExport.js';
import { lockScroll } from '../lib/scrollLock.js';
import { cleanTag, learnTags, suggestTags } from '../lib/tags.js';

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

const SHORT = 12;            // the tags offered before "all of them"

/**
 * Tags for the picked ones, as on Letterboxd: first the ones the visitor's own patterns point to
 * for the ticked films, each with why (see tags.js), then the rest of theirs, or a new one typed.
 * A suggestion tapped goes on the ticked films its pattern fits, any other tag on all of them;
 * tapped again (on all of those already), it comes off the ones it was added to here. The tags a
 * watch had already stay: Letterboxd's are the ones to change those.
 *
 *   rows, early     the picked watches, the `early` ones picked just now first
 *   added, onAdd    {id: [tag]} given here, and its setter
 *   aim, onAim      the ids ticked (a Set), and its setter
 */
function TagStep({ rows, early, films, model, added, onAdd, aim, onAim }) {
  const [typed, setTyped] = useState('');
  const [all, setAll] = useState(false);
  const aimed = rows.filter(e => aim.has(e.id));
  const keysOf = (e) => new Set([...otherTags(e), ...(added[e.id] || [])].map(t => t.toLowerCase()));
  // For the ticked films (all of them, none ticked): what their patterns point to, then the rest.
  const ranked = useMemo(() => suggestTags(aimed.length ? aimed : rows, model),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [[...aim].join(','), model]);
  const known = new Set(ranked.map(r => r.key));
  const fresh = [...new Set(Object.values(added).flat())].filter(t => !known.has(t.toLowerCase())).map(tag => ({ tag, key: tag.toLowerCase(), fit: [] }));
  const offer = [...ranked.filter(r => r.fit.length), ...fresh, ...ranked.filter(r => !r.fit.length)];
  const want = cleanTag(typed);
  const matching = want ? offer.filter(r => r.key.includes(want)) : offer;
  const suggested = want ? [] : matching.filter(r => r.fit.length).slice(0, 8);
  const others = matching.filter(r => !suggested.includes(r));
  const shown = want || all ? others : others.slice(0, SHORT);
  const exact = want && offer.some(r => r.key === want);
  const counted = want && isTheatreTag(want);

  // A suggestion goes on the ticked films its pattern fits; any other tag on all the ticked ones.
  const goesOn = (r) => (r.fit.length ? aimed.filter(e => r.fit.includes(e.id)) : aimed);
  const stateOf = (r) => {
    const on = goesOn(r), n = on.filter(e => keysOf(e).has(r.key)).length;
    return !on.length || !n ? 'off' : n === on.length ? 'on' : 'some';
  };
  const give = (tag, list) => onAdd(old => {
    const next = { ...old };
    list.forEach(e => { if (!keysOf(e).has(tag.toLowerCase())) next[e.id] = [...(next[e.id] || []), tag]; });
    return next;
  });
  const take = (key, ids) => onAdd(old => {
    const next = { ...old };
    ids.forEach(id => { next[id] = (next[id] || []).filter(t => t.toLowerCase() !== key); });
    return next;
  });
  const tap = (r) => (stateOf(r) === 'on' ? take(r.key, goesOn(r).map(e => e.id)) : give(r.tag, goesOn(r)));
  const enter = () => {
    if (!want || counted || !aimed.length) return;
    give(offer.find(r => r.key === want)?.tag || want, aimed);
    setTyped('');
  };
  const tick = (id) => onAim(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const many = rows.length > 1;
  const chip = (r) => {
    const state = stateOf(r), some = r.fit.length && aimed.length > 1 && goesOn(r).length < aimed.length;
    return (
      <button key={r.key} className={`tag-chip ${state}${r.why ? ' why' : ''}`} aria-pressed={state === 'on'} disabled={!aimed.length} onClick={() => tap(r)}>
        {state === 'on' && <Check size={13} strokeWidth={3} />}<span>{r.tag}</span>
        {r.why && <small>{r.why}{some ? ` · ${goesOn(r).length} of ${aimed.length} ticked` : ''}</small>}
      </button>
    );
  };

  return (
    <>
      <div className="tag-pick">
        <label className="field tag-field">
          <Tag size={15} style={{ color: 'var(--text2)' }} />
          <input value={typed} onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); enter(); } }}
            placeholder={ranked.length ? 'Find or add a tag' : 'Add a tag'} aria-label="Find or add a tag" enterKeyHint="done" />
          {typed && <button className="field-clear" onClick={() => setTyped('')} aria-label="Clear"><X size={15} /></button>}
        </label>
        <div className="tag-chips">
          {suggested.length > 0 && <>
            <span className="tag-label">From your patterns</span>
            <div className="tag-chip-row" role="group" aria-label="Suggested from your patterns">{suggested.map(chip)}</div>
          </>}
          {(shown.length > 0 || (want && !exact)) && <>
            {!want && <span className="tag-label">{suggested.length ? 'Your other tags' : 'Your tags'}</span>}
            <div className="tag-chip-row" role="group" aria-label="Your tags">
              {want && !exact && (
                <button className="tag-chip new" onClick={enter} disabled={counted || !aimed.length}>
                  {counted ? `“${want}” is counted already` : <><Plus size={14} /> Add “{want}”</>}
                </button>
              )}
              {shown.map(chip)}
              {!want && !all && others.length > SHORT && <button className="tag-more" onClick={() => setAll(true)}>All {others.length}</button>}
            </div>
          </>}
        </div>
        {!ranked.length && !want && <p className="tag-hint">No tags in your diary yet. Type one and press Enter.</p>}
        {many && <p className="tag-hint">{aimed.length ? `Tags go on the ${plural(aimed.length, 'ticked film', 'ticked films')}; a suggested one only on those it fits.` : 'Tick a film to tag it.'}</p>}
      </div>
      <div className="ask-list tag-rows">
        {rows.map((e, i) => {
          const mine = added[e.id] || [], had = otherTags(e);
          // Picked just now, then (from Mark visits) the ones marked before, under their own heading.
          const heading = early > 0 && early < rows.length && (i === 0 ? 'Picked now' : i === early ? 'Already marked' : null);
          return (
            <Fragment key={e.id}>
            {heading && <h3 className="tag-group">{heading}</h3>}
            <div className={`tag-row ${aim.has(e.id) ? 'aimed' : ''}`}>
              {many && (
                <button className="tag-tick" role="checkbox" aria-checked={aim.has(e.id)} aria-label={`Tag ${e.title}`} onClick={() => tick(e.id)}>
                  {aim.has(e.id) && <Check size={14} strokeWidth={3} />}
                </button>
              )}
              <button className="tag-film" tabIndex={-1} onClick={() => many && tick(e.id)}>
                <span className="tag-art"><Poster path={films[e.filmKey]?.poster_path} name={e.title} size="w92" /></span>
                <span className="tag-name"><b>{e.title}</b><small>{dayLabel(e.date)}</small></span>
              </button>
              <div className="tag-on">
                {had.map(t => <span key={t} className="tag-chip had">{t}</span>)}
                {mine.map(t => (
                  <span key={t} className="tag-chip mine">{t}
                    <button onClick={() => take(t.toLowerCase(), [e.id])} aria-label={`Take ${t} off ${e.title}`}><X size={12} /></button>
                  </span>
                ))}
                {!had.length && !mine.length && <span className="tag-none">No tags</span>}
              </div>
            </div>
            </Fragment>
          );
        })}
      </div>
    </>
  );
}

/**
 * Which of these were in a theatre? A tap marks one, another tap takes it off. Then, if they like,
 * tags for the ones picked (TagStep).
 *
 *   entries                  the watches to show, oldest first
 *   mark                     opened from Mark visits, and what they are ('Your 2026 watches'). Without
 *                            it, they're the new ones a sync brought in: Letterboxd's feed has no tags.
 *   diary                    every watch, for the tags given before
 *   onSave(picked, shown, tags)  their ids: the ones picked, and all of them; and {id: [tag]}
 *                            given the picked ones here
 *   onClose()                closed without saving: Mark visits only. The new ones a sync brought in
 *                            are answered however it's closed (nothing tapped: none of them), so
 *                            they aren't left waiting as "new".
 */
export default function TheatreAsk({ entries, films, country, mark, diary = [], onSave, onClose }) {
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
  // Tags: a second look at the same sheet, for the picked ones.
  const [step, setStep] = useState('pick');
  const [tags, setTags] = useState({});
  const [aim, setAim] = useState(() => new Set());
  // What the diary's tags say, learnt once the tags are opened.
  const tagging = step === 'tags';
  const model = useMemo(() => (tagging ? learnTags(diary, films, country) : null), [tagging, diary, films, country]);
  const rows = [...shown.filter(e => picked.has(e.id) && !was.has(e.id)), ...shown.filter(e => picked.has(e.id) && was.has(e.id))];
  const tagged = rows.filter(e => tags[e.id]?.length).length;
  const toTags = () => {
    const now = rows.filter(e => !was.has(e.id));
    setAim(new Set((now.length ? now : rows).map(e => e.id)));
    setStep('tags');
  };
  const added = [...picked].filter(id => !was.has(id)).length, dropped = [...was].filter(id => !picked.has(id)).length;
  const label = added && !dropped ? `Save ${plural(added, 'theatre visit', 'theatre visits')}` : added || dropped ? 'Save changes'
    : tagged ? 'Save tags' : mark ? 'Done' : one ? 'No, at home' : 'None of them';
  const save = () => onSave([...picked], shown.map(e => e.id), Object.fromEntries(rows.filter(e => tags[e.id]?.length).map(e => [e.id, tags[e.id]])));
  const leave = mark ? onClose : save;
  close.current = leave;
  let order = 0;
  return (
    <motion.div className="modal-backdrop ask-backdrop" onClick={leave} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div ref={dialog} tabIndex={-1} className="modal ask" role="dialog" aria-modal="true" aria-labelledby="ask-title" onClick={e => e.stopPropagation()}
        initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 280, damping: 30 }}>
        <div className="ask-head">
          {step === 'tags' ? (
            <div>
              <h2 id="ask-title">Add tags</h2>
              <p>{rows.length > 1 ? 'Your Letterboxd tags. The ones your past watches point to come first. Untick a film to leave it out.' : 'Your Letterboxd tags, or a new one. The ones your past watches point to come first.'}</p>
            </div>
          ) : (
            <div>
              <h2 id="ask-title">{mark ? 'Which were in a theatre?' : one ? 'Was this in a theatre?' : 'Any of these in a theatre?'}</h2>
              <p>{mark ? `${mark}. Tap to mark or unmark.` : one ? 'New in your diary. Tap it if you saw it on the big screen.' : 'New in your diary. Tap the ones you saw on the big screen.'}</p>
            </div>
          )}
          <button className="icon-btn" onClick={leave} aria-label="Close"><X size={18} /></button>
        </div>
        {step === 'tags' && <TagStep rows={rows} early={rows.filter(e => !was.has(e.id)).length} films={films} model={model} added={tags} onAdd={setTags} aim={aim} onAim={setAim} />}
        {step === 'pick' && shown.length > 12 && (
          <label className="field ask-search">
            <Search size={16} style={{ color: 'var(--text2)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a film" aria-label="Find a film" />
            {q && <button className="field-clear" onClick={() => setQ('')} aria-label="Clear search"><X size={15} /></button>}
          </label>
        )}
        {step === 'pick' && <div className="ask-list">
          {!found.length && <p className="ask-none">No film called “{q.trim()}” here.</p>}
          {found.map(([title, list]) => (
            <section key={title}>
              {title && <h3>{title}</h3>}
              <div className="ask-cards">{list.map(e => <Card key={e.id} entry={e} film={films[e.filmKey]} order={order++} picked={picked.has(e.id)} onPick={() => toggle(e.id)} />)}</div>
            </section>
          ))}
        </div>}
        <div className="ask-foot">
          {step === 'tags' ? <button className="btn btn-ghost" onClick={() => setStep('pick')}>Back</button>
            : picked.size ? (
              <button className="btn btn-ghost ask-tags" onClick={toTags}>
                <Tag size={16} /> Tags{tagged > 0 && <span>{tagged}</span>}
              </button>
            ) : mark && <button className="btn btn-ghost" onClick={onClose}>Cancel</button>}
          <button className="btn btn-primary" onClick={save}>{label}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}
