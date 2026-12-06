import type { TrendPoint } from './nutrition';
import type { DayEntry, RideLog } from './types';
import { dayIndex, parseISODate, startOfWeek, toISODate } from './week';

/**
 * Weekly score (0–100): how much of the week's plan got done.
 *
 * Components, each 0..1 then weighted:
 *   lifting 35  sessions finished / planned (capped at 1)
 *   z2      25  Z2 minutes / weekly target
 *   key     15  key rides / weekly target
 *   protein 15  days protein ≥ 90% of that day's target / 7
 *   logging 10  days with a weigh-in / 7
 * A component without a target (0 planned, or no weight data for protein) drops out and its
 * weight is spread proportionally over the rest. Rest days never cost anything by themselves:
 * the plan is per week, not per day.
 */

export type ComponentKey = 'lifting' | 'z2' | 'key' | 'protein' | 'logging';
export type ComponentStatus = 'done' | 'on-track' | 'behind';

export const WEIGHTS: Record<ComponentKey, number> = { lifting: 35, z2: 25, key: 15, protein: 15, logging: 10 };
export const STREAK_MIN = 70;
export const ELITE_MIN = 90;
/** Protein counts for a day at ≥ 90% of target. */
export const PROTEIN_HIT = 0.9;

export interface ScoreTargets {
  /** Planned lifting sessions per week (default: min(queue length, 5)). */
  liftsPerWeek: number;
  z2MinutesPerWeek: number;
  keyRidesPerWeek: number;
  /** g/kg of trend weight; with the trend this gives each day's protein target. */
  proteinGPerKg: number;
}

export interface ScoreInput {
  now: Date;
  /** Dates (YYYY-MM-DD) of finished lifting sessions, one entry per session. */
  liftDates: string[];
  rides: RideLog[];
  days: DayEntry[];
  trend: TrendPoint[];
  targets: ScoreTargets;
}

export interface ScoreComponent {
  key: ComponentKey;
  /** Amount done (sessions, minutes, rides, days). */
  amount: number;
  /** Amount for full marks. */
  target: number;
  /** amount / target, capped at 1. */
  ratio: number;
  /** Effective weight after redistribution; 0 when the component doesn't apply. */
  weight: number;
  /** Points earned = ratio × weight. */
  points: number;
  active: boolean;
  status: ComponentStatus;
  /** What's still to do, e.g. "2 lifts", "95 min Z2"; undefined when done or not applicable. */
  left?: string;
}

export interface WeekScore {
  start: string;
  end: string;
  /** Days of the week that have happened, today included (7 once over). */
  elapsed: number;
  final: boolean;
  score: number;
  label: string;
  components: ScoreComponent[];
  /** Current week only: best score still reachable. Equals score once final. */
  max: number;
  /** Current week only: score if the rest of the week goes at the same rate. Equals score once final. */
  projected: number;
  /** "2 lifts", "95 min Z2", "key ride": the volume items still open this week. */
  left: string[];
}

export function scoreLabel(score: number): string {
  if (score >= 90) return 'Elite week';
  if (score >= 75) return 'Strong week';
  if (score >= 60) return 'Solid week';
  if (score >= 40) return 'Building';
  return 'Reset week';
}

/** Default planned sessions: one pass of the queue, at most 5. */
export const plannedLifts = (queueLength: number, max = 5) => Math.max(0, Math.min(queueLength, max));

const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Pre-indexed data so scoring many weeks stays linear. */
export interface ScoreIndex {
  input: ScoreInput;
  liftsByDay: Map<string, number>;
  ridesByDay: Map<string, { z2: number; key: number }>;
  dayByDate: Map<string, DayEntry>;
  /** Sorted trend, for "trend on or before date". */
  trend: TrendPoint[];
  /** Earliest date with any data. */
  first?: string;
}

export function indexScoreInput(input: ScoreInput): ScoreIndex {
  const liftsByDay = new Map<string, number>();
  for (const d of input.liftDates) liftsByDay.set(d, (liftsByDay.get(d) ?? 0) + 1);
  const ridesByDay = new Map<string, { z2: number; key: number }>();
  for (const r of input.rides) {
    const cur = ridesByDay.get(r.date) ?? { z2: 0, key: 0 };
    if (r.type === 'z2') cur.z2 += r.minutes;
    if (r.type === 'tempo' || r.type === 'vo2') cur.key += 1;
    ridesByDay.set(r.date, cur);
  }
  const dayByDate = new Map(input.days.map((d) => [d.date, d]));
  const trend = [...input.trend].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const dates = [...liftsByDay.keys(), ...ridesByDay.keys(), ...input.days.filter((d) => d.weightKg !== undefined || d.kcal !== undefined || d.proteinG !== undefined).map((d) => d.date)];
  const out: ScoreIndex = { input, liftsByDay, ridesByDay, dayByDate, trend };
  if (dates.length) out.first = dates.reduce((m, d) => (d < m ? d : m));
  return out;
}

/** Trend value on or before `date` (binary search). */
function trendAt(trend: TrendPoint[], date: string): number | undefined {
  let lo = 0;
  let hi = trend.length - 1;
  let found: number | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = trend[mid]!;
    if (p.date <= date) {
      found = p.trend;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Score of the Mon–Sun week containing `weekOf`. Weeks in the future of `now` score 0. */
export function scoreWeek(idx: ScoreIndex, weekOf: Date): WeekScore {
  const { input } = idx;
  const t = input.targets;
  const ws = startOfWeek(weekOf);
  const start = toISODate(ws);
  const end = toISODate(addDays(ws, 6));
  const today = toISODate(input.now);
  const final = end < today;
  const elapsed = final ? 7 : start > today ? 0 : Math.min(7, dayIndex(input.now) + 1);

  let lifts = 0;
  let z2 = 0;
  let keys = 0;
  let proteinHits = 0;
  let weighIns = 0;
  let proteinKnown = false;
  let liftToday = false;
  let proteinToday = false;
  let weighToday = false;
  for (let i = 0; i < elapsed; i++) {
    const d = toISODate(addDays(ws, i));
    const l = idx.liftsByDay.get(d) ?? 0;
    lifts += l;
    const r = idx.ridesByDay.get(d);
    if (r) {
      z2 += r.z2;
      keys += r.key;
    }
    const day = idx.dayByDate.get(d);
    const tw = trendAt(idx.trend, d);
    const pTarget = tw !== undefined ? Math.round(tw * t.proteinGPerKg) : undefined;
    if (pTarget !== undefined && pTarget > 0) proteinKnown = true;
    const pHit = pTarget !== undefined && pTarget > 0 && day?.proteinG !== undefined && day.proteinG >= pTarget * PROTEIN_HIT;
    if (pHit) proteinHits++;
    const wHit = day?.weightKg !== undefined;
    if (wHit) weighIns++;
    if (d === today) {
      liftToday = l > 0;
      proteinToday = pHit;
      weighToday = wHit;
    }
  }
  // A week with no weight data before it has no protein target at all; the trend up to the
  // week's end decides (a weigh-in later in the week still sets targets from that day on).
  if (!proteinKnown) proteinKnown = trendAt(idx.trend, end) !== undefined && t.proteinGPerKg > 0;

  // Days still open, for "max reachable" (one per day): today counts when it hasn't been used yet.
  const open = (usedToday: boolean) => {
    if (final) return 0;
    if (elapsed === 0) return 7;
    return 7 - elapsed + (usedToday ? 0 : 1);
  };

  interface Raw { key: ComponentKey; amount: number; target: number; active: boolean; maxAmount: number; projAmount: number; leftText?: (rest: number) => string; discrete: boolean }
  const rate = (a: number) => (elapsed > 0 ? (a * 7) / elapsed : 0);
  const raws: Raw[] = [
    {
      key: 'lifting', amount: lifts, target: t.liftsPerWeek, active: t.liftsPerWeek > 0, discrete: true,
      maxAmount: lifts + open(liftToday), projAmount: rate(lifts),
      leftText: (n) => plural(Math.ceil(n), 'lift'),
    },
    {
      key: 'z2', amount: z2, target: t.z2MinutesPerWeek, active: t.z2MinutesPerWeek > 0, discrete: false,
      maxAmount: final ? z2 : Infinity, projAmount: rate(z2),
      leftText: (n) => `${Math.ceil(n)} min Z2`,
    },
    {
      key: 'key', amount: keys, target: t.keyRidesPerWeek, active: t.keyRidesPerWeek > 0, discrete: true,
      maxAmount: keys + open(false), projAmount: rate(keys),
      leftText: (n) => (Math.ceil(n) === 1 ? 'key ride' : `${Math.ceil(n)} key rides`),
    },
    {
      key: 'protein', amount: proteinHits, target: 7, active: proteinKnown, discrete: true,
      maxAmount: proteinHits + open(proteinToday), projAmount: rate(proteinHits),
    },
    {
      key: 'logging', amount: weighIns, target: 7, active: true, discrete: true,
      maxAmount: weighIns + open(weighToday), projAmount: rate(weighIns),
    },
  ];

  const activeWeight = raws.reduce((s, r) => s + (r.active ? WEIGHTS[r.key] : 0), 0);
  const scale = activeWeight > 0 ? 100 / activeWeight : 0;
  const cap = (a: number, target: number) => (target > 0 ? Math.max(0, Math.min(1, a / target)) : 0);

  let score = 0;
  let max = 0;
  let projected = 0;
  const left: string[] = [];
  const components: ScoreComponent[] = raws.map((r) => {
    const weight = r.active ? WEIGHTS[r.key] * scale : 0;
    const ratio = r.active ? cap(r.amount, r.target) : 0;
    const points = ratio * weight;
    score += points;
    max += r.active ? cap(r.maxAmount, r.target) * weight : 0;
    projected += r.active ? cap(Math.max(r.amount, r.projAmount), r.target) * weight : 0;

    // Pace counts only the days already over: today is still in play.
    const expected = (r.target * Math.max(0, elapsed - 1)) / 7;
    const onPace = r.discrete ? r.amount >= Math.floor(expected) : r.amount >= expected * 0.85;
    const status: ComponentStatus = ratio >= 1 ? 'done' : final ? 'behind' : onPace ? 'on-track' : 'behind';
    const c: ScoreComponent = { key: r.key, amount: r.amount, target: r.target, ratio, weight, points, active: r.active, status };
    if (r.active && ratio < 1 && r.leftText) {
      c.left = r.leftText(r.target - r.amount);
      left.push(c.left);
    }
    return c;
  });

  const s = Math.round(score);
  return {
    start, end, elapsed, final,
    score: s,
    label: scoreLabel(s),
    components,
    max: final ? s : Math.max(s, Math.round(max)),
    projected: final ? s : Math.max(s, Math.round(projected)),
    left: final ? [] : left,
  };
}

export const weekScore = (input: ScoreInput, weekOf: Date = input.now) => scoreWeek(indexScoreInput(input), weekOf);

/**
 * Scores of completed weeks, oldest first: the last `n` before the current week, never earlier
 * than the first week with any data. `n` undefined = all of them.
 */
export function scoreHistory(idx: ScoreIndex, n?: number): WeekScore[] {
  const cur = startOfWeek(idx.input.now);
  if (!idx.first) return [];
  const firstWeek = toISODate(startOfWeek(parseISODate(idx.first)));
  const out: WeekScore[] = [];
  for (let i = 1; n === undefined || i <= n; i++) {
    const w = addDays(cur, -7 * i);
    if (toISODate(w) < firstWeek) break;
    out.push(scoreWeek(idx, w));
  }
  return out.reverse();
}

export interface Streak {
  /** Consecutive completed weeks ≥ 70, counting back from last week. */
  completed: number;
  /** The current week has already reached 70. */
  alive: boolean;
  /** Streak including the current week when alive. */
  current: number;
  /** Points the current week still needs to reach 70 (0 when alive). */
  need: number;
  /** Best streak ever (current one included). */
  best: number;
}

/** `history` = completed weeks oldest first; `now` = the current week's score. */
export function weekStreak(history: Pick<WeekScore, 'score'>[], now: Pick<WeekScore, 'score'>): Streak {
  let completed = 0;
  for (let i = history.length - 1; i >= 0 && history[i]!.score >= STREAK_MIN; i--) completed++;
  let best = 0;
  let run = 0;
  for (const w of history) {
    run = w.score >= STREAK_MIN ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const alive = now.score >= STREAK_MIN;
  const current = completed + (alive ? 1 : 0);
  return { completed, alive, current, need: alive ? 0 : STREAK_MIN - now.score, best: Math.max(best, current) };
}
