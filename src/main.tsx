import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clean up any stale dev-mode service workers so browsers never get stuck on old caches
if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (scriptUrl.includes('dev-sw.js') || scriptUrl.includes('sw.js')) {
          void reg.unregister();
        }
      });
    })
    .catch(() => {});
}

// Recover automatically if a freshly deployed build replaces an old lazy-loaded chunk hash
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    const key = 'racehub_preload_reloaded';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
