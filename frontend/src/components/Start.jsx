import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, AtSign, Download, FileArchive, Rss, Upload } from 'lucide-react';
import { useStore } from '../store.jsx';

/** Letterboxd's export: the ZIP downloads straight away (after signing in, if asked). */
export const EXPORT_URL = 'https://letterboxd.com/data/export/';
const ACCEPT = '.zip,.csv,application/zip,text/csv';

/** A link that downloads it. */
export function ExportLink({ children = 'Download your export from Letterboxd' }) {
  return (
    <a className="export-link" href={EXPORT_URL} target="_blank" rel="noopener noreferrer">
      <Download size={13} /> {children}
    </a>
  );
}

/** A button that picks the export from disk. */
export function ImportButton({ label = 'Import' }) {
  const { importFile, busy } = useStore();
  const picker = useRef(null);
  return (
    <>
      <input ref={picker} type="file" accept={ACCEPT} hidden onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
      <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => picker.current?.click()}><Upload size={14} /> {label}</button>
    </>
  );
}

/** Drop or pick the Letterboxd export (its ZIP, or diary.csv). */
export function ImportDrop({ compact = false }) {
  const { importFile, busy } = useStore();
  const [over, setOver] = useState(false);
  const picker = useRef(null);
  const take = (file) => file && importFile(file);
  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      style={compact ? { minHeight: 110 } : undefined}
      role="button" tabIndex={0}
      onClick={() => !busy && picker.current?.click()}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && picker.current?.click()}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
    >
      <input ref={picker} type="file" accept={ACCEPT} hidden onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <span className="drop-icon"><Upload size={22} /></span>
      <b>Drop your export here</b>
      <span className="muted small">the ZIP, or diary.csv · or click to choose</span>
    </div>
  );
}

/** A Letterboxd username, for the latest watches from their feed. */
export function ConnectForm({ initial = '' }) {
  const { sync, busy } = useStore();
  const [name, setName] = useState(initial);
  const submit = (e) => { e.preventDefault(); if (name.trim()) sync(name); };
  return (
    <form onSubmit={submit} className="row" style={{ flexWrap: 'nowrap' }}>
      <label className="field" style={{ flex: 1 }}>
        <AtSign size={16} style={{ color: 'var(--text2)' }} />
        <input value={name} onChange={e => setName(e.target.value)} placeholder="username" aria-label="Your Letterboxd username" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </label>
      <button className="btn btn-primary" disabled={!name.trim() || !!busy}>Connect <ArrowRight size={16} /></button>
    </form>
  );
}

const words = ['Your', 'film', 'life,', 'wrapped.'];

export default function Start() {
  return (
    <div className="welcome">
      <div className="hero">
        <motion.span className="hero-kicker" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>🎬 For Letterboxd</motion.span>
        <h1 className="hero-title">
          {words.map((w, i) => (
            <motion.span key={w} className={`word ${i === 3 ? 'grad' : ''}`}
              initial={{ opacity: 0, y: 40, rotateX: -60 }} animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ delay: 0.1 + i * 0.12, type: 'spring', stiffness: 200, damping: 20 }}>{w}</motion.span>
          ))}
        </h1>
        <motion.p className="hero-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }}>
          Every stat about how you watch: your best-rated films, busiest weeks, theatre trips, streaks and the extremes. Then play it back as your Wrapped.
        </motion.p>
        <div className="reel-row" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map(i => (
            <motion.span key={i} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: [0, -8, 0] }}
              transition={{ opacity: { delay: 0.8 + i * 0.07 }, y: { delay: 0.8 + i * 0.07, duration: 3, repeat: Infinity, ease: 'easeInOut', repeatDelay: i * 0.2 } }}
              style={{ rotate: `${(i - 3) * 4}deg`, filter: `hue-rotate(${i * 18}deg)` }} />
          ))}
        </div>
      </div>

      <div className="start-grid">
        <motion.div className="start-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
          <div className="start-head">
            <span className="start-icon"><FileArchive size={22} /></span>
            <div><h2>Import your history</h2><div className="tag-line">Everything you've ever logged, tags included</div></div>
          </div>
          <div className="steps">
            <span>1. <ExportLink /></span>
            <span>2. Drop the ZIP it downloads here</span>
          </div>
          <ImportDrop />
        </motion.div>

        <motion.div className="start-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
          <div className="start-head">
            <span className="start-icon"><Rss size={22} /></span>
            <div><h2>Stay up to date</h2><div className="tag-line">Your newest watches, each time you open this</div></div>
          </div>
          <div className="steps">
            <span>Your public Letterboxd feed brings in your <b>latest ~50 diary entries</b>.</span>
            <span>Import the export once for your whole history, then let this keep it fresh.</span>
          </div>
          <ConnectForm />
        </motion.div>
      </div>

      <div className="info-strip">
        {[
          ['🍿', 'Theatre trips', 'Tag a watch theatre or cinema on Letterboxd, and it counts as a theatre trip. You can also mark any watch 🍿 here.'],
          ['🏷️', 'Tags need the export', 'Letterboxd\'s feed has no tags, so watches it brings in can\'t say they were in a theatre. Re-import, or mark them here.'],
          ['🔒', 'Stays in your browser', 'Your diary never leaves this device. Only usernames and film titles go to the server, to fetch the feed and posters.'],
        ].map(([emoji, title, text], i) => (
          <motion.div key={title} className="info-item" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.08 }}>
            <span className="emoji">{emoji}</span>
            <span><b>{title}</b>{text}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
