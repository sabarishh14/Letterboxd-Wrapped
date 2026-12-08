import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import { poster } from '../lib/format.js';

// The story's knockout: two of the best films at a time, tap the one you loved more, until one is left.

const REVEAL_MS = 7000;
const ROUNDS = { 4: 'Quarter-final', 2: 'Semi-final', 1: 'The final' };
// The two best rated can only meet in the final.
const SEEDS = { 8: [0, 7, 3, 4, 1, 6, 2, 5], 4: [0, 3, 1, 2], 2: [0, 1] };
const CONFETTI = ['#f7d56b', '#ff8000', '#00e054', '#40bcf4', '#ff5d7a', '#ffffff'];

function Film({ film, size = 'w342' }) {
  return film.poster_path ? <img src={poster(film.poster_path, size)} alt="" draggable={false} /> : <span className="no-poster">{film.name}</span>;
}

/** One of the two. It flies in from its side; picked, it comes forward; not picked, it drops away. */
function Contender({ film, side, state, onPick }) {
  const from = side === 'left' ? -1 : 1;
  const look = {
    waiting: { x: 0, y: 0, rotate: from * 3.5, rotateY: 0, scale: 1, opacity: 1, transition: { type: 'spring', stiffness: 170, damping: 15, mass: 0.9, delay: side === 'left' ? 0.05 : 0.13 } },
    picked: { x: `${from * -54}%`, y: 4, rotate: 0, rotateY: 0, scale: 1.15, opacity: 1, transition: { type: 'spring', stiffness: 210, damping: 17 } },
    dropped: { x: `${from * 45}%`, y: 520, rotate: from * 48, rotateY: from * 50, scale: 0.75, opacity: 0, transition: { duration: 0.62, ease: [0.5, 0, 0.85, 0.45], opacity: { delay: 0.34, duration: 0.28 } } },
  };
  return (
    <motion.button className={`contender ${state}`} style={{ zIndex: state === 'picked' ? 3 : 1 }} onClick={onPick} disabled={state !== 'waiting'} aria-label={`${film.name}, loved more`}
      initial={{ x: `${from * 190}%`, y: 60, rotate: from * 34, rotateY: from * -60, scale: 0.8, opacity: 0 }} animate={look[state]}
      exit={{ opacity: 0, scale: 1.45, y: -40, transition: { duration: 0.24, ease: 'easeIn' } }} whileTap={{ scale: 0.94 }}>
      <span className="contender-art"><Film film={film} /><i /></span>
      <b>{film.name}</b>
    </motion.button>
  );
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => {
    const angle = (i / 46) * Math.PI * 2 + Math.random(), far = 90 + Math.random() * 190;
    return { x: Math.cos(angle) * far, y: Math.sin(angle) * far * 0.9 - 130, turn: (Math.random() - 0.5) * 1100, ms: 1.7 + Math.random() * 1.3, colour: CONFETTI[i % CONFETTI.length], round: i % 4 === 0, wait: 0.42 + Math.random() * 0.1 };
  }), []);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <motion.i key={i} className={b.round ? 'round' : ''} style={{ background: b.colour }} initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
          animate={{ x: [0, b.x, b.x * 1.18], y: [0, b.y, b.y + 480], rotate: [0, b.turn * 0.5, b.turn], rotateX: [0, 260, 900], scale: [0, 1, 0.9], opacity: [1, 1, 0] }}
          transition={{ duration: b.ms, delay: b.wait, times: [0, 0.3, 1], ease: ['easeOut', 'easeIn'] }} />
      ))}
    </div>
  );
}

function Winner({ film, beaten, label, onAgain }) {
  return (
    <motion.div className="winner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
      <motion.div className="rays" aria-hidden="true" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.25, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}><i /></motion.div>
      <Confetti />
      <motion.div className="kicker" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.5 }}>{label}</motion.div>
      <motion.div className="winner-art" initial={{ rotateY: -200, scale: 0.35, y: 40 }} animate={{ rotateY: 0, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 74, damping: 12, delay: 0.08 }}>
        <span className="contender-art"><Film film={film} size="w500" /><i /></span>
      </motion.div>
      <motion.h2 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>{film.name}</motion.h2>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.5 }}>
        {beaten && <span>It beat {beaten.name} in the final.</span>}
        <button onClick={onAgain}><RotateCcw size={13} /> Choose again</button>
      </motion.p>
    </motion.div>
  );
}

/**
 *   films      2, 4 or 8, best first
 *   label      'Your film of 2026'
 *   pick       the one chosen before, if any; onPick(film) keeps one
 *   takeTap    a ref: a function here gets every tap first, and returns true if it used it
 *   run(ms)    lets the story go on by itself after that long; run(null) has it wait
 */
export default function FaceOff({ films, label, pick, onPick, takeTap, run, onNext }) {
  const order = useMemo(() => SEEDS[films.length].map(i => films[i]), [films]);
  const [picks, setPicks] = useState([]);            // the winner of each match so far
  const [chosen, setChosen] = useState(null);        // of the match on screen
  const [result, setResult] = useState(() => (pick ? { film: pick } : null));
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => films.forEach(m => { if (m.poster_path) new Image().src = poster(m.poster_path, 'w342'); }), [films]);

  // Matches go in order: the first round's, then their winners'. All of it follows from the picks.
  const field = [...order, ...picks];
  const match = picks.length, pair = [field[match * 2], field[match * 2 + 1]];
  let round = films.length / 2, nth = match;
  while (nth >= round && round > 1) { nth -= round; round /= 2; }
  const out = new Set(picks.map((won, i) => (field[i * 2] === won ? field[i * 2 + 1] : field[i * 2]).film_key));
  if (chosen) out.add(pair.find(m => m !== chosen).film_key);

  useEffect(() => { run(result ? REVEAL_MS : null); }, [result, run]);
  // A tap beside the right poster isn't a wish to leave: Skip does that.
  useEffect(() => {
    takeTap.current = (step, how) => !result && step > 0 && how === 'tap';
    return () => { takeTap.current = null; };
  }, [result, takeTap]);

  const choose = (film) => {
    if (chosen) return;
    setChosen(film);
    const final = round === 1;
    if (final) onPick(film);
    timer.current = setTimeout(() => {
      if (final) setResult({ film, beaten: pair.find(m => m !== film) });
      else setPicks(p => [...p, film]);
      setChosen(null);
    }, final ? 1050 : 760);
  };
  const again = () => { setPicks([]); setResult(null); };

  return (
    <div className="faceoff">
      <AnimatePresence mode="wait">
        {result ? <Winner key="winner" film={result.film} beaten={result.beaten} label={label} onAgain={again} /> : (
          <motion.div key="choose" className="choose" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.22 } }}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={round} className={`kicker ${round === 1 ? 'gold' : ''}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.3 }}>
                {ROUNDS[round]}{round > 1 && <span> · {nth + 1} of {round}</span>}
              </motion.div>
            </AnimatePresence>
            <motion.h2 initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>Which did you love more?</motion.h2>
            <div className={`ring ${round === 1 ? 'final' : ''}`}>
              <AnimatePresence mode="popLayout">
                <motion.div key={match} className="pair" exit={{ opacity: 0, transition: { duration: 0.24 } }}>
                  {pair.map((film, i) => <Contender key={film.film_key} film={film} side={i ? 'right' : 'left'} state={!chosen ? 'waiting' : chosen === film ? 'picked' : 'dropped'} onPick={() => choose(film)} />)}
                  <motion.span className="versus" aria-hidden="true" initial={{ scale: 3.2, opacity: 0, rotate: -30 }} animate={chosen ? { scale: 0, opacity: 0, rotate: 60 } : { scale: 1, opacity: 1, rotate: -8 }}
                    transition={chosen ? { duration: 0.18 } : { type: 'spring', stiffness: 420, damping: 18, delay: 0.42 }}>VS</motion.span>
                </motion.div>
              </AnimatePresence>
            </div>
            <motion.div className="bracket" aria-hidden="true" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.5 }}>
              {order.map(m => <span key={m.film_key} className={out.has(m.film_key) ? 'out' : pair.includes(m) ? 'up' : ''}>{m.poster_path && <img src={poster(m.poster_path, 'w92')} alt="" />}</span>)}
            </motion.div>
            <motion.div className="skip" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}><button onClick={onNext}>Skip</button></motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
