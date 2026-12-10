import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { StoreProvider } from './store.jsx';
import './styles/theme.css';
import './styles/stats.css';
import './styles/app.css';

// A page opened before a new version went live asks for parts of the old one, which are gone: it's
// loaded again to get the new one (not more than once a minute, should that not help).
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('tldw-reloaded') || 0) < 60000) return;
    sessionStorage.setItem('tldw-reloaded', String(Date.now()));
  } catch { return; }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
