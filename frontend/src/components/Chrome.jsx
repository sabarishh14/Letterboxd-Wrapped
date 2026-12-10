import { AnimatePresence, motion } from 'framer-motion';
import { Moon, RefreshCw, Settings as Gear, Sun, X } from 'lucide-react';
import { LetterboxdLogo, Logo, Wordmark, useMastheadSeen } from './ui.jsx';
import { useStore } from '../store.jsx';
import Dunesday from './Dunesday.jsx';

const GITHUB_USER = 'sabarishh14';
const WAIT = 20;                                   // this many films to look up: a wait long enough for the poll

const ago = (ms) => {
  if (!ms) return 'not synced yet';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'synced just now';
  if (min < 60) return `synced ${min}m ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `synced ${h}h ago` : `synced ${Math.round(h / 24)}d ago`;
};

export function TopBar({ page, setPage, hasData, onSettings, onBrand }) {
  const { settings, sync, busy, updateSettings } = useStore();
  const syncing = busy?.kind === 'sync' || (busy?.quiet && busy?.kind === 'match');
  const isLight = settings.theme === 'matinee';
  const big = useMastheadSeen();                    // the page's own big name is showing: none here
  return (
    <header className={`topbar ${big ? '' : 'with-word'}`}>
      <button className="brand" onClick={onBrand} aria-label="TLDW for Letterboxd">
        <Logo size={30} />
        <span className="brand-name"><Wordmark /><small>for Letterboxd</small></span>
      </button>
      {hasData && (
        <nav className="nav">
          {[['stats', 'Stats'], ['films', 'Films']].map(([id, label]) => (
            <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>
              {page === id && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span className="nav-label">{label}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="topbar-actions" style={hasData ? undefined : { marginLeft: 'auto' }}>
        {settings.username && (
          <button className="sync-chip" onClick={() => !busy && sync()} title="Sync with Letterboxd">
            <span className="avatar">{settings.username[0].toUpperCase()}</span>
            <span className="who">@{settings.username}</span>
            <span className="when">{syncing ? 'syncing…' : ago(settings.lastSync)}</span>
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
          </button>
        )}
        {settings.theme !== 'lb' && (
          <button className="icon-btn" onClick={() => updateSettings({ theme: isLight ? 'midnight' : 'matinee' })} aria-label="Light or dark">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={isLight ? 'sun' : 'moon'} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}>
                {isLight ? <Sun size={17} /> : <Moon size={17} />}
              </motion.span>
            </AnimatePresence>
          </button>
        )}
        <button className="icon-btn" onClick={onSettings} aria-label="Settings"><Gear size={17} /></button>
      </div>
    </header>
  );
}

/** The import or sync in progress: a ring that fills as films are found. */
export function Busy() {
  const { busy } = useStore();
  const show = busy && !busy.quiet;
  const pct = busy?.total ? Math.round((busy.done / busy.total) * 100) : null;
  const r = 36, c = 2 * Math.PI * r;
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="busy-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="busy-card" initial={{ scale: 0.92, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0 }}>
            <div className="busy-ring-wrap">
            {/* Before there's a count: the ring goes round the mark. */}
            {pct == null && <Logo size={40} />}
            <svg className="busy-ring" viewBox="0 0 84 84">
              <circle cx="42" cy="42" r={r} fill="none" stroke="var(--bg3)" strokeWidth="7" />
              <motion.circle cx="42" cy="42" r={r} fill="none" stroke="url(#ring)" strokeWidth="7" strokeLinecap="round"
                transform="rotate(-90 42 42)" strokeDasharray={c}
                animate={pct == null ? { strokeDashoffset: [c * 0.75, c * 0.25, c * 0.75], rotate: [0, 360] } : { strokeDashoffset: c * (1 - pct / 100) }}
                transition={pct == null ? { duration: 1.6, repeat: Infinity, ease: 'linear' } : { duration: 0.4 }} style={{ originX: '42px', originY: '42px' }} />
              <defs><linearGradient id="ring"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent2)" /></linearGradient></defs>
              {pct != null && <text x="42" y="47" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--text)">{pct}%</text>}
            </svg>
            </div>
            <h3>{busy.label}</h3>
            {busy.total ? (
              <>
                <p className="muted small">{busy.done.toLocaleString('en-IN')} of {busy.total.toLocaleString('en-IN')} films matched on TMDB</p>
                <div className="progress"><div style={{ width: `${pct}%` }} /></div>
                <div className="busy-film">
                  <AnimatePresence mode="wait">
                    <motion.div key={busy.last || 'start'} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }}>
                      {busy.last ? `…${busy.last}` : 'Starting…'}
                    </motion.div>
                  </AnimatePresence>
                </div>
                <p className="muted small" style={{ marginTop: '0.5rem' }}>The first time takes a while; films are remembered after that.</p>
                {busy.total >= WAIT && <Dunesday compact />}
              </>
            ) : <p className="muted small">One moment…</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Toast() {
  const { notice, dismissNotice } = useStore();
  return (
    <AnimatePresence>
      {notice && (
        <motion.div key={notice.text} className={`toast ${notice.tone}`} role="status"
          initial={{ opacity: 0, y: 30, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 30, x: '-50%' }}>
          <span className="dot" />
          <span>{notice.text}</span>
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={dismissNotice} aria-label="Dismiss"><X size={14} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <a className="made-by" href={`https://github.com/${GITHUB_USER}`} target="_blank" rel="noopener noreferrer" title="Sabarish SB on GitHub">
        <img src={`https://github.com/${GITHUB_USER}.png?size=96`} alt="" width="36" height="36" loading="lazy" />
        <span><small>Made by</small><b>Sabarish SB</b></span>
      </a>
      <div className="footer-notes">
        <span className="footer-lb">Diaries from <LetterboxdLogo /></span>
        <span>An independent project, not affiliated with Letterboxd.</span>
        <span>Film data and posters from <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
      </div>
    </footer>
  );
}
