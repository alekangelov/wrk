import { useEffect, useState, useSyncExternalStore } from 'react';

export interface RestState {
  endsAt: number;
  total: number;
}

const KEY = 'wrk.rest';
const listeners = new Set<() => void>();

function load(): RestState | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as RestState | null;
  } catch {
    return null;
  }
}

let state: RestState | null = load();

function set(next: RestState | null) {
  state = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

let audio: AudioContext | undefined;

/** Must be called from a user gesture so iOS allows sound later. */
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* no audio support */
  }
}

export function beep() {
  if (!audio) return;
  const t = audio.currentTime;
  for (const offset of [0, 0.22]) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t + offset);
    g.gain.exponentialRampToValueAtTime(0.35, t + offset + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.18);
    o.connect(g).connect(audio.destination);
    o.start(t + offset);
    o.stop(t + offset + 0.2);
  }
  navigator.vibrate?.(200);
}

export function startRest(sec: number) {
  unlockAudio();
  set({ endsAt: Date.now() + sec * 1000, total: sec });
}

export function adjustRest(deltaSec: number) {
  if (!state) return;
  set({ endsAt: state.endsAt + deltaSec * 1000, total: Math.max(1, state.total + deltaSec) });
}

export function clearRest() {
  set(null);
}

export function useRest(): RestState | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/** Re-renders every `ms` while `active`. */
export function useNow(ms: number, active = true): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, active]);
  return now;
}
