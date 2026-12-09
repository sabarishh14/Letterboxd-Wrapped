import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, AtSign, Check, Copy, Download, Upload } from 'lucide-react';
import { useStore } from '../store.jsx';
import { readExport, usernameOf } from '../lib/letterboxdExport.js';
import { LetterboxdLogo } from './ui.jsx';

/**
 * Letterboxd's export: the ZIP downloads straight away. Signed out, the same page asks you to
 * sign in, then reloads and downloads.
 */
export const EXPORT_URL = 'https://letterboxd.com/data/export/';
const ACCEPT = '.zip,.csv,application/zip,text/csv';

/**
 * On a phone, tapping a letterboxd.com link opens the Letterboxd app, which can't export: it
 * hands the link back to the browser, which hands it to the app, round and round. An address
 * typed or pasted into the browser never opens an app, so phones get the address to copy.
 */
export const onPhone = typeof navigator !== 'undefined'
  && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent)));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* nothing more to try */ }
    box.remove();
    return ok;
  }
}

/** Getting the export: a link that downloads it, or on a phone its address to copy into the browser. */
export function ExportLink({ children = 'Download your export from Letterboxd', button = false }) {
  const [copied, setCopied] = useState(false);
  if (!onPhone) {
    return (
      <a className={button ? 'btn btn-ghost btn-sm' : 'export-link'} href={EXPORT_URL} target="_blank" rel="noopener noreferrer">
        <Download size={button ? 14 : 13} /> {children}
      </a>
    );
  }
  const copy = async () => {
    if (await copyText(EXPORT_URL)) { setCopied(true); setTimeout(() => setCopied(false), 5000); }
  };
  if (button) {
    return (
      <button className="btn btn-ghost btn-sm" onClick={copy}>
        {copied ? <><Check size={14} /> Copied. Paste in your browser</> : <><Copy size={14} /> Copy export link</>}
      </button>
    );
  }
  return (
    <span className="export-copy">
      In your browser, not the Letterboxd app, open
      <span className="export-address">
        <b>letterboxd.com/data/export</b>
        <button type="button" className={`copy-btn ${copied ? 'copied' : ''}`} onClick={copy} aria-label="Copy the address">{copied ? <><Check size={13} /> <span>Copied</span></> : <><Copy size={13} /> <span>Copy</span></>}</button>
      </span>
    </span>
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

/** Drop or pick the Letterboxd export (its ZIP, or diary.csv). It's imported at once, unless
 *  `onFile` takes it; `picked` ({title, note}) then shows what was. */
export function ImportDrop({ compact = false, onFile, picked }) {
  const { importFile, busy } = useStore();
  const [over, setOver] = useState(false);
  const picker = useRef(null);
  const take = (file) => file && (onFile || importFile)(file);
  return (
    <div
      className={`drop ${over ? 'over' : ''} ${picked ? 'picked' : ''}`}
      style={compact ? { minHeight: 110 } : undefined}
      role="button" tabIndex={0}
      onClick={() => !busy && picker.current?.click()}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && picker.current?.click()}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
    >
      <input ref={picker} type="file" accept={ACCEPT} hidden onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <span className="drop-icon">{picked ? <Check size={22} /> : <Upload size={22} />}</span>
      <b>{picked?.title || (onPhone ? 'Choose your export' : 'Drop your export here')}</b>
      <span className="muted small">{picked?.note || (onPhone ? 'the ZIP, or diary.csv' : 'the ZIP, or diary.csv · or click to choose')}</span>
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

/**
 * Both things a diary needs, in either order: the username (new watches, from the feed) and the
 * export (the whole history, with tags). Nothing is kept until both are here, so neither is
 * forgotten. An export says whose it is, so adding it first fills in the username.
 */
function SetUp() {
  const { setUp, busy } = useStore();
  const [name, setName] = useState('');
  const [nameProblem, setNameProblem] = useState('');
  const [exported, setExported] = useState(null);
  const [fileProblem, setFileProblem] = useState('');
  const typed = usernameOf(name);
  const owner = exported?.username;
  // A typo can be another member's name, and their watches would be mixed in: the two must agree.
  const someoneElses = typed && owner && typed.toLowerCase() !== owner.toLowerCase();
  const ready = typed && exported && !someoneElses && !busy;

  const rename = (value) => { setName(value); setNameProblem(''); };
  const take = async (file) => {
    setFileProblem('');
    try {
      const read = await readExport(await file.arrayBuffer(), file.name);
      if (!read.watches.length) throw new Error('That export has no diary entries. Pick the ZIP, or its diary.csv.');
      setExported(read);
      if (!typed && read.username) rename(read.username);
    } catch (e) {
      setExported(null);
      setFileProblem(e.message || 'That file couldn\'t be read.');
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    if (ready) setNameProblem(await setUp(typed, exported) || '');
  };

  const picked = exported && {
    title: `${exported.watches.length.toLocaleString('en-IN')} ${exported.watches.length === 1 ? 'watch' : 'watches'} found`,
    note: onPhone ? 'Tap to choose another' : 'Click to choose another',
  };
  const missing = !typed && !exported ? 'Add your username and your export to start.'
    : !typed ? 'Now add your username.' : !exported ? 'Now add your export.' : someoneElses ? 'The export is from another account.' : 'All set.';

  return (
    <form className="setup" onSubmit={submit}>
      <div className="start-grid">
        <motion.div className="start-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
          <div className="start-head">
            <span className={`start-icon ${typed && !nameProblem && !someoneElses ? 'done' : ''}`}>{typed && !nameProblem && !someoneElses ? <Check size={22} /> : 1}</span>
            <div><h2>Your username</h2><div className="tag-line">Brings in your new watches automatically</div></div>
          </div>
          <label className="field">
            <AtSign size={16} style={{ color: 'var(--text2)' }} />
            <input value={name} onChange={e => rename(e.target.value)} placeholder="username" aria-label="Your Letterboxd username" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </label>
          {nameProblem && <p className="small problem" role="alert">{nameProblem}. Check the spelling.</p>}
          {someoneElses && (
            <p className="small problem" role="alert">This export is @{owner}'s. <button type="button" className="text-btn" onClick={() => rename(owner)}>Use @{owner}</button></p>
          )}
          <div className="steps">
            <span>Each time you open this, your <b>latest ~50 diary entries</b> are checked for anything new.</span>
            <span>It's the name in your profile's address: letterboxd.com/<b>username</b></span>
          </div>
        </motion.div>

        <motion.div className="start-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
          <div className="start-head">
            <span className={`start-icon ${exported ? 'done' : ''}`}>{exported ? <Check size={22} /> : 2}</span>
            <div><h2>Your export</h2><div className="tag-line">Everything you've ever logged, tags included</div></div>
          </div>
          <div className="steps">
            <span>1. <ExportLink /></span>
            <span>2. {onPhone ? 'Choose the ZIP it downloads, below' : 'Drop the ZIP it downloads here'}</span>
          </div>
          <ImportDrop onFile={take} picked={picked} />
          {fileProblem && <p className="small problem" role="alert">{fileProblem}</p>}
        </motion.div>
      </div>

      <div className="setup-go">
        <button className="btn btn-primary" disabled={!ready}>Show my stats <ArrowRight size={18} /></button>
        <span className="muted small" role="status">{missing}</span>
      </div>
    </form>
  );
}

const words = ['Too', 'long.', 'Did', 'watch.'];

export default function Start() {
  return (
    <div className="welcome">
      <div className="hero">
        <motion.div className="hero-fans" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}><span aria-hidden="true">🧡💚💙</span> A passion project by Letterboxd fans</motion.div>
        <motion.div className="hero-for" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>From your <LetterboxdLogo /> diary</motion.div>
        <h1 className="hero-title" aria-label={words.join(' ')}>
          {words.map((w, i) => (
            <motion.span key={w} className={`word ${i >= 2 ? 'grad' : ''}`}
              initial={{ opacity: 0, y: 40, rotateX: -60 }} animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ delay: 0.1 + i * 0.12, type: 'spring', stiffness: 200, damping: 20 }}>{w}</motion.span>
          ))}
        </h1>
        <motion.p className="hero-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }}>
          Every stat about how you watch: your best-rated films, busiest weeks, theatre trips, streaks and the extremes. Then play your year back as a story.
        </motion.p>
        <div className="reel-row" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map(i => (
            <motion.span key={i} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: [0, -8, 0] }}
              transition={{ opacity: { delay: 0.8 + i * 0.07 }, y: { delay: 0.8 + i * 0.07, duration: 3, repeat: Infinity, ease: 'easeInOut', repeatDelay: i * 0.2 } }}
              style={{ rotate: `${(i - 3) * 4}deg`, filter: `hue-rotate(${i * 18}deg)` }} />
          ))}
        </div>
      </div>

      <SetUp />

      <div className="info-strip">
        {[
          ['🍿', 'Count your theatre trips', <>When you log a film on Letterboxd, add the tag <q>theatre</q> or <q>cinema</q>. Each one counts as a theatre trip.</>],
          ['🏷️', 'New theatre trips', 'New watches come in without their tags. Import a fresh export now and then, or mark them 🍿 here.'],
          ['🔒', 'Stays in your browser', 'Your diary never leaves this device. Only your username and film titles go to the server, to fetch the feed and posters.'],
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
