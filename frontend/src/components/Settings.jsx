import { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, RefreshCw, Trash2, X } from 'lucide-react';
import { useStore } from '../store.jsx';
import { ConnectForm, ExportLink, ImportDrop } from './Start.jsx';
import { isSeries } from '../lib/diary.js';

const THEMES = [
  { id: 'dt-dark', label: 'DailyTrack', theme: 'dt', mode: 'dark', bg: '#080b12', dots: ['#6366f1', '#06b6d4', '#8b5cf6'] },
  { id: 'dt-light', label: 'DailyTrack light', theme: 'dt', mode: 'light', bg: '#eef2f6', dots: ['#6366f1', '#06b6d4', '#8b5cf6'] },
  { id: 'lb', label: 'Letterboxd', theme: 'lb', mode: 'dark', bg: '#14181c', dots: ['#ff8000', '#00e054', '#40bcf4'] },
];

const ago = (ms) => {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

export default function Settings({ onClose }) {
  const { settings, updateSettings, entries, films, watched, sync, busy, forgetUsername, wipe, persistent, putBack } = useStore();
  const [confirm, setConfirm] = useState(false);
  const current = settings.theme === 'lb' ? 'lb' : settings.mode === 'light' ? 'dt-light' : 'dt-dark';
  const filmKeys = new Set(entries.map(e => e.filmKey));
  const matched = [...filmKeys].filter(k => films[k]).length;
  const series = [...filmKeys].filter(k => isSeries(films[k]));

  const download = () => {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), entries, films, watched }, null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'letterboxd-wrapped-data.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <motion.div className="drawer-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.aside className="drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}>
        <div className="drawer-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <section>
          <h3>Theme</h3>
          <div className="theme-options">
            {THEMES.map(t => (
              <button key={t.id} className={`theme-card ${current === t.id ? 'active' : ''}`} onClick={() => updateSettings({ theme: t.theme, mode: t.mode })}>
                <span className="swatch" style={{ background: t.bg, border: '1px solid var(--border)' }}>
                  {t.dots.map((c, i) => <i key={c} style={{ background: c, left: 8 + i * 12 }} />)}
                </span>
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Your Letterboxd</h3>
          {settings.username ? (
            <>
              <div className="kv"><span>Connected</span><b>@{settings.username}</b></div>
              {settings.lastSync && <div className="kv"><span>Last synced</span><span>{ago(settings.lastSync)}</span></div>}
              <div className="row">
                <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => sync()}><RefreshCw size={14} className={busy?.kind === 'sync' ? 'spin' : ''} /> Sync now</button>
                <button className="btn btn-ghost btn-sm" onClick={forgetUsername}>Disconnect</button>
              </div>
              <p className="muted small">Syncs bring in your latest ~50 diary entries. Letterboxd's feed has no tags, so mark theatre watches here or re-import.</p>
            </>
          ) : (
            <>
              <ConnectForm />
              <p className="muted small">Your newest watches come in each time you open this.</p>
            </>
          )}
        </section>

        <section>
          <h3>Import your export</h3>
          <ImportDrop compact />
          <p className="small"><ExportLink>Download a fresh export</ExportLink></p>
          <p className="muted small">Importing again only adds what's new, and fills in tags and reviews.</p>
        </section>

        <section>
          <h3>Your data</h3>
          <div className="kv"><span>Watches</span><b>{entries.length.toLocaleString('en-IN')}</b></div>
          <div className="kv"><span>Films found on TMDB</span><b>{matched.toLocaleString('en-IN')} of {filmKeys.size.toLocaleString('en-IN')}</b></div>
          {watched.length > 0 && <div className="kv"><span>Marked watched, never logged</span><b>{watched.length.toLocaleString('en-IN')}</b></div>}
          {series.length > 0 && (
            <div>
              <div className="kv"><span>Series, left out of the stats</span><b>{series.length}</b></div>
              <div className="series-list">
                {series.map(k => (
                  <span key={k}>
                    {films[k].title}
                    {films[k].manual && <button onClick={() => putBack(k)} disabled={!!busy} title="Not a series? Count it again" aria-label={`Count ${films[k].title} again`}><X size={12} /></button>}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="muted small">{persistent ? 'Kept in this browser only. Clearing your browser data clears it too.' : 'This browser won\'t let the site keep data, so it\'s gone when you close the tab.'}</p>
          <div className="row">
            <button className="btn btn-ghost btn-sm" onClick={download} disabled={!entries.length}><Download size={14} /> Download my data</button>
            {!confirm ? (
              <button className="btn btn-danger btn-sm" onClick={() => setConfirm(true)} disabled={!entries.length && !settings.username}><Trash2 size={14} /> Clear everything</button>
            ) : (
              <button className="btn btn-danger btn-sm" onClick={async () => { await wipe(); setConfirm(false); onClose(); }}>Yes, clear it all</button>
            )}
          </div>
        </section>

        <section>
          <h3>About</h3>
          <p className="muted small">
            Letterboxd Wrapped is an independent project, not affiliated with or endorsed by Letterboxd.
            Film data and posters from <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>: this product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </section>
      </motion.aside>
    </>
  );
}
