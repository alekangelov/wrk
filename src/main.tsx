import { registerSW } from 'virtual:pwa-register';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { repo } from './store';
import './ui/app.css';

/** iOS 26 standalone bug: viewport stops short of the screen bottom; expose the gap to CSS. */
function trackViewportGap() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  if (!standalone) return;
  const update = () => {
    const gap = Math.max(0, window.screen.height - window.innerHeight);
    document.documentElement.style.setProperty('--vp-gap', `${gap}px`);
  };
  update();
  window.addEventListener('resize', update);
}

async function boot() {
  trackViewportGap();
  // autoUpdate: a new deploy activates and reloads the page instead of serving the old cache.
  registerSW({ immediate: true });
  // Ask iOS/Safari not to evict our IndexedDB.
  void navigator.storage?.persist?.();
  await repo.ensureSeeded();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
