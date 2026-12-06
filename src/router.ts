import { useSyncExternalStore } from 'react';

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

/** Current route as path segments, e.g. "#/settings/sessions/push1" → ["settings","sessions","push1"]. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

export const href = (path: string) => `#/${path}`;

export function go(path: string): void {
  window.location.hash = href(path);
  window.scrollTo(0, 0);
}
