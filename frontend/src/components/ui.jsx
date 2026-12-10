import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { poster as posterUrl } from '../lib/format.js';
import logoForDark from '../assets/letterboxd-logo-h-neg-rgb.svg';
import logoForLight from '../assets/letterboxd-logo-h-pos-rgb.svg';

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Inside it, a picture is being taken: whatever would move shows as it ends. */
export const Still = createContext(false);

/** A number that counts up when it first shows, and eases to a new value (another year). From DailyTrack. */
export function CountUp({ value, decimals = 0, duration = 900 }) {
  const still = useContext(Still);
  const [shown, setShown] = useState(() => (still || reducedMotion() ? value : 0));
  const shownRef = useRef(shown);
  useEffect(() => {
    if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
    if (still || reducedMotion()) { shownRef.current = value; setShown(value); return undefined; }
    const from = shownRef.current || 0;
    const startedAt = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const next = from + (value - from) * (1 - Math.pow(1 - t, 3));
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, still]);
  if (typeof value !== 'number' || Number.isNaN(value)) return <>{value ?? '—'}</>;
  return <>{decimals > 0 ? shown.toFixed(decimals) : Math.round(shown).toLocaleString('en-IN')}</>;
}

/** A section that rises into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className = 'stats-section', as = 'div' }) {
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 28, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Tag>
  );
}

/** Stars for a rating, ½ for a half. */
export function Stars({ rating, className = 'stars' }) {
  if (!rating) return null;
  const full = Math.floor(rating);
  return <span className={className} aria-label={`${rating} stars`}>{'★'.repeat(full)}{rating % 1 ? '½' : ''}</span>;
}

/** Text as big as its box allows: a long name gets smaller instead of being cut off. */
export function Fit({ children, max = 27, lines = 1 }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el) return;
      let size = max;
      const tooBig = () => {
        el.style.fontSize = `${size}px`;
        return el.scrollWidth > el.clientWidth || el.scrollHeight > lines * size * 1.1 + 2;
      };
      while (tooBig() && size > 11) size -= 1;
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [children, max, lines]);
  return <b ref={box} className="fit">{children}</b>;
}

/** A film's poster, or its name on a plain card while there's none. */
export function Poster({ path, name, size = 'w342', className }) {
  const [failed, setFailed] = useState(false);
  const src = posterUrl(path, size);
  if (!src || failed) return <div className="poster-ph">{name}</div>;
  return <img className={className} src={src} alt={name} loading="lazy" onError={() => setFailed(true)} />;
}

/** Letterboxd's own logo, as its brand page gives it. They allow it as a link to their site, so it
 *  always is one, and never stands for this app (letterboxd.com/about/brand). */
export function LetterboxdLogo() {
  return (
    <a className="lb-logo" href="https://letterboxd.com/" target="_blank" rel="noopener noreferrer" aria-label="Letterboxd">
      <img className="for-dark" src={logoForDark} alt="" />
      <img className="for-light" src={logoForLight} alt="" />
    </a>
  );
}

/** The mark: three lines of a diary blended into one, the summary. Each line is one of the theme's
 *  colours, paling as they meet. (The tab icon, public/favicon.svg, is this mark in Letterboxd's colours.) */
const MARK_LINES = [[12.5, 'var(--accent3)'], [24, 'var(--accent)'], [35.5, 'var(--accent2)']];
const markLine = (y) => `M8 ${y}H11.5C22.97 ${y} 18.53 24 30 24H40`;

export function Logo({ size = 32 }) {
  // Its own names for its colours: with two on the page, one hidden would blank the other's.
  const id = `lw${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className="brand-mark" width={size} height={size} style={{ width: size, height: size }} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--accent)' }} />
          <stop offset="1" style={{ stopColor: 'var(--accent2)' }} />
        </linearGradient>
        {MARK_LINES.map(([, color], i) => (
          <linearGradient key={color} id={`${id}-${i}`} gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="40" y2="0">
            <stop offset="0" style={{ stopColor: color }} />
            <stop offset="0.206" style={{ stopColor: color }} />
            <stop offset="0.688" style={{ stopColor: 'var(--logo-mix)' }} />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        ))}
      </defs>
      <rect width="48" height="48" rx="13" fill="#14181c" />
      <rect x="1.25" y="1.25" width="45.5" height="45.5" rx="11.75" fill="none" stroke={`url(#${id}-ring)`} strokeWidth="2.5" />
      {MARK_LINES.map(([y], i) => <path key={y} d={markLine(y)} fill="none" stroke={`url(#${id}-${i})`} strokeWidth="3.2" strokeLinecap="round" />)}
    </svg>
  );
}

/** The name: four letters, coloured as one word. The opening (Intro.jsx) draws it the same way, and
 *  lands on this one. */
export const Wordmark = () => <b className="brand-word wordmark">{['T', 'L', 'D', 'W'].map((c, i) => <span key={c} style={{ '--i': i }}>{c}</span>)}</b>;

/** The name, big: TLDW, what it stands for (nearly), and who it's for. Sized in em, so the opening's
 *  bigger one lands on the page's exactly. */
export function Lockup({ as: Tag = 'div' }) {
  return (
    <Tag className="lockup" aria-label="TLDW for Letterboxd">
      <span className="lockup-word wordmark" aria-hidden="true">{['T', 'L', 'D', 'W'].map((c, i) => <span key={c} style={{ '--i': i }}>{c}</span>)}</span>
      <span className="lockup-full" aria-hidden="true">Too long, did<s>n’t</s> watch</span>
      <span className="lockup-for" aria-hidden="true">for Letterboxd</span>
    </Tag>
  );
}

// Whether a page's big name is on screen: the header shows its own word only once it's scrolled away.
let mastheadSeen = false;
const watchers = new Set();
const setMastheadSeen = (seen) => { if (seen !== mastheadSeen) { mastheadSeen = seen; watchers.forEach(f => f()); } };
const watchMasthead = (f) => { watchers.add(f); return () => watchers.delete(f); };
export const useMastheadSeen = () => useSyncExternalStore(watchMasthead, () => mastheadSeen);

/** The big name at the top of the start page. The opening lands on it. */
export function Masthead() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    setMastheadSeen(true);
    const io = new IntersectionObserver(([e]) => setMastheadSeen(e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' });
    io.observe(ref.current);
    return () => { io.disconnect(); setMastheadSeen(false); };
  }, []);
  return <div ref={ref} className="masthead"><Lockup as="h1" /></div>;
}
