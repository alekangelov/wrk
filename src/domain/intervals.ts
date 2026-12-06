/** Key-ride interval plans and wall-clock timer math. Pure: no DOM, no Date.now(). */

export type SegmentKind = 'warmup' | 'work' | 'recover' | 'cooldown';

export interface Segment {
  kind: SegmentKind;
  label: string;
  seconds: number;
  target: string;
}

export type PresetId = 'tempo' | 'vo2' | 'z2' | 'easy';
export const PRESETS: PresetId[] = ['tempo', 'vo2', 'z2', 'easy'];

export interface RidePlan {
  preset: PresetId;
  name: string;
  /** Ride type to log when done. */
  rideType: 'tempo' | 'vo2' | 'z2' | 'easy';
  segments: Segment[];
}

const MIN = 60;
const EASY_TARGET = 'Zone 1–2 / spin easy';
const COOL_TARGET = 'Zone 1 / easy spin, cadence up';

function repeats(n: number, work: Omit<Segment, 'kind'>, recoverSec: number): Segment[] {
  const out: Segment[] = [];
  for (let i = 1; i <= n; i++) {
    out.push({ kind: 'work', ...work, label: `${work.label} ${i}/${n}` });
    if (i < n) out.push({ kind: 'recover', label: 'Recover', seconds: recoverSec, target: EASY_TARGET });
  }
  return out;
}

export const isPreset = (v: string | undefined): v is PresetId => PRESETS.includes(v as PresetId);

/** Clamp a steady-ride length to something sane, in whole minutes. */
export const steadyMinutes = (min: number | undefined, fallback: number) => {
  const m = min !== undefined && Number.isFinite(min) ? Math.round(min) : fallback;
  return Math.min(300, Math.max(5, m));
};

export function buildPlan(preset: PresetId, opts: { minutes?: number } = {}): RidePlan {
  switch (preset) {
    case 'tempo':
      return {
        preset, name: 'Tempo 3×12', rideType: 'tempo',
        segments: [
          { kind: 'warmup', label: 'Warm-up', seconds: 10 * MIN, target: 'Zone 1–2 / build gradually' },
          ...repeats(3, { label: 'Tempo', seconds: 12 * MIN, target: 'Zone 3–4 / ~85–90% FTP / talk in short phrases' }, 4 * MIN),
          { kind: 'cooldown', label: 'Cool-down', seconds: 10 * MIN, target: COOL_TARGET },
        ],
      };
    case 'vo2':
      return {
        preset, name: 'VO2 5×4', rideType: 'vo2',
        segments: [
          { kind: 'warmup', label: 'Warm-up', seconds: 10 * MIN, target: 'Zone 1–2 / build gradually' },
          { kind: 'warmup', label: 'Opener 1', seconds: 30, target: 'Zone 5 / brisk, not all-out' },
          { kind: 'warmup', label: 'Easy', seconds: 90, target: EASY_TARGET },
          { kind: 'warmup', label: 'Opener 2', seconds: 30, target: 'Zone 5 / brisk, not all-out' },
          { kind: 'warmup', label: 'Easy', seconds: 150, target: EASY_TARGET },
          ...repeats(5, { label: 'VO2', seconds: 4 * MIN, target: 'Zone 5 / ~110–120% FTP / hard but even' }, 4 * MIN),
          { kind: 'cooldown', label: 'Cool-down', seconds: 10 * MIN, target: COOL_TARGET },
        ],
      };
    case 'z2': {
      const m = steadyMinutes(opts.minutes, 60);
      return {
        preset, name: `Zone 2 ${m} min`, rideType: 'z2',
        segments: [{ kind: 'work', label: 'Zone 2', seconds: m * MIN, target: 'Zone 2 / ~65–75% FTP / conversational' }],
      };
    }
    case 'easy': {
      const m = steadyMinutes(opts.minutes, 40);
      return {
        preset, name: `Easy spin ${m} min`, rideType: 'easy',
        segments: [{ kind: 'work', label: 'Easy spin', seconds: m * MIN, target: 'Zone 1 / ~55% FTP / legs loose' }],
      };
    }
  }
}

/** Segment lengths after per-segment adjustments (seconds added; never below 0). */
export function adjusted(segments: Segment[], adjust: readonly number[] = []): Segment[] {
  return segments.map((s, i) => ({ ...s, seconds: Math.max(0, s.seconds + (adjust[i] ?? 0)) }));
}

export const totalSeconds = (segments: Segment[]) => segments.reduce((n, s) => n + s.seconds, 0);

export interface Position {
  /** Current segment; equals segments.length when the plan is complete. */
  index: number;
  /** Seconds into the current segment. */
  inSegment: number;
  /** Seconds left in the current segment (0 when done). */
  left: number;
  /** Overall progress 0..1. */
  progress: number;
  done: boolean;
}

export function positionAt(segments: Segment[], elapsedSec: number): Position {
  const total = totalSeconds(segments);
  const e = Math.max(0, elapsedSec);
  let start = 0;
  for (let i = 0; i < segments.length; i++) {
    const end = start + segments[i]!.seconds;
    if (e < end) return { index: i, inSegment: e - start, left: end - e, progress: total ? e / total : 0, done: false };
    start = end;
  }
  return { index: segments.length, inSegment: 0, left: 0, progress: 1, done: true };
}

/* ---------------- wall-clock timer state ---------------- */

export interface TimerState {
  preset: PresetId;
  minutes?: number; // steady presets
  /** ms epoch of Start; undefined = not started. */
  startedAt?: number;
  /** ms epoch when paused; undefined = running. */
  pausedAt?: number;
  /** Total paused ms before the current pause. */
  pausedMs: number;
  /** Per-segment second deltas (skip, ±30 s). */
  adjust: number[];
}

export const newTimer = (preset: PresetId, minutes?: number): TimerState =>
  minutes !== undefined ? { preset, minutes, pausedMs: 0, adjust: [] } : { preset, pausedMs: 0, adjust: [] };

/** Seconds of riding so far (pauses excluded). */
export function elapsedSec(t: TimerState, now: number): number {
  if (t.startedAt === undefined) return 0;
  const end = t.pausedAt ?? now;
  return Math.max(0, (end - t.startedAt - t.pausedMs) / 1000);
}

export function start(t: TimerState, now: number): TimerState {
  if (t.startedAt !== undefined) return resume(t, now);
  return { ...t, startedAt: now };
}

export function pause(t: TimerState, now: number): TimerState {
  if (t.startedAt === undefined || t.pausedAt !== undefined) return t;
  return { ...t, pausedAt: now };
}

export function resume(t: TimerState, now: number): TimerState {
  if (t.pausedAt === undefined) return t;
  const { pausedAt, ...rest } = t;
  return { ...rest, pausedMs: t.pausedMs + Math.max(0, now - pausedAt) };
}

/**
 * Lengthens/shortens the current segment by `delta` seconds. A segment is never cut
 * shorter than the time already spent in it, so shortening past "now" just ends it.
 */
export function adjustCurrent(t: TimerState, plan: RidePlan, now: number, delta: number): TimerState {
  const segs = adjusted(plan.segments, t.adjust);
  const pos = positionAt(segs, elapsedSec(t, now));
  if (pos.done) return t;
  const base = plan.segments[pos.index]!.seconds;
  const cur = segs[pos.index]!.seconds;
  const next = Math.max(pos.inSegment, cur + delta);
  const adjust = plan.segments.map((_, i) => t.adjust[i] ?? 0);
  adjust[pos.index] = next - base;
  return { ...t, adjust };
}

/** Ends the current segment now. */
export function skipSegment(t: TimerState, plan: RidePlan, now: number): TimerState {
  return adjustCurrent(t, plan, now, -Infinity);
}

/** Whole minutes to log for `elapsed` seconds of riding. */
export const rideMinutes = (elapsed: number) => Math.max(1, Math.round(elapsed / 60));

/** "m:ss" or "h:mm:ss". */
export function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
