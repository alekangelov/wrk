import { useSyncExternalStore } from 'react';
import { isPreset, type TimerState } from '../domain/intervals';

/** The started ride timer, persisted so it survives reloads / the app being killed. */
const KEY = 'wrk.rideTimer';
const listeners = new Set<() => void>();

function load(): TimerState | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TimerState | null;
    return t && isPreset(t.preset) && typeof t.startedAt === 'number' && Array.isArray(t.adjust) ? t : null;
  } catch {
    return null;
  }
}

let state: TimerState | null = typeof localStorage === 'undefined' ? null : load();

export function saveRideTimer(next: TimerState | null) {
  state = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage full / private mode: keep in memory */
  }
  listeners.forEach((l) => l());
}

export function useRideTimer(): TimerState | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/** Route path for a ride-timer preset, e.g. "ride/z2?min=60". */
export const ridePath = (preset: TimerState['preset'], minutes?: number) =>
  `ride/${preset}${minutes !== undefined && (preset === 'z2' || preset === 'easy') ? `?min=${Math.round(minutes)}` : ''}`;
