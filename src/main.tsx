import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { repo } from './store';
import './ui/app.css';

async function boot() {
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
