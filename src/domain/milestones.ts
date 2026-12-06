import { bestE1rm, e1rm } from './e1rm';
import type { TrendPoint } from './nutrition';
import type { ExerciseKind, Exposure, RideLog } from './types';
import type { Unit } from './units';

/**
 * Milestones: thresholds on real training data, all derived (nothing stored but which ones were
 * already celebrated). Each metric is a running total or running best, so the unlock date is the
 * first day it crossed the threshold.
 */

export type MilestoneCategory = 'strength' | 'volume' | 'consistency' | 'body' | 'riding';
export type MilestoneIcon = 'strength' | 'plate' | 'pr' | 'sets' | 'sessions' | 'z2' | 'key' | 'streak' | 'elite' | 'body' | 'goal';

export const CATEGORY_ORDER: MilestoneCategory[] = ['strength', 'volume', 'riding', 'consistency', 'body'];
export const CATEGORY_LABEL: Record<MilestoneCategory, string> = {
  strength: 'Strength',
  volume: 'Volume',
  riding: 'Riding',
  consistency: 'Consistency',
  body: 'Body',
};

/** A dated value; timelines are sorted by date and non-decreasing. */
export interface Pt {
  date: string;
  value: number;
}

export interface MilestoneLift {
  id: string;
  name: string;
  kind: ExerciseKind;
  unit: Unit;
  /** Finished exposures, oldest first, weights in `unit`. */
  history: Exposure[];
}

export interface MilestoneInput {
  today: string;
  lifts: MilestoneLift[];
  /** Finished workouts: date + number of done sets. */
  sessions: { date: string; sets: number }[];
  rides: RideLog[];
  trend: TrendPoint[];
  weightGoal?: { targetKg: number; startKg?: number; startDate?: string };
  /**
   * Week scores oldest first: completed weeks dated by their Sunday, then (optionally) the current
   * week dated today with `final: false`.
   */
  weeks: { date: string; score: number; final: boolean }[];
  /** Unit for unit-agnostic milestones (plate clubs). */
  unit: Unit;
}

export interface MilestoneCtx {
  input: MilestoneInput;
  /** Running best e1RM per lift id. */
  e1rm: Map<string, Pt[]>;
  /** Running best of (heaviest barbell set / plate threshold in that lift's unit), per plate count. */
  plates: Map<number, Pt[]>;
  prs: Pt[];
  sets: Pt[];
  sessions: Pt[];
  z2Hours: Pt[];
  keyRides: Pt[];
  streak: Pt[];
  eliteWeeks: Pt[];
  /** kg of trend-weight progress toward the goal (running best). */
  weight?: { dir: 1 | -1; start: number; target: number; distance: number; progress: Pt[] };
}

export interface MilestoneProgress {
  current: number;
  target: number;
  /** When the threshold was first crossed. */
  date?: string;
}

export interface MilestoneDef {
  id: string;
  title: string;
  description: string;
  category: MilestoneCategory;
  icon: MilestoneIcon;
  /** Tiers of the same metric share a ladder; only the next locked tier is shown. */
  ladder: string;
  /** Unit label for progress, e.g. "kg", "sets", "h". */
  unit: string;
  progress: (ctx: MilestoneCtx) => MilestoneProgress;
}

export interface Milestone extends MilestoneProgress {
  id: string;
  title: string;
  description: string;
  category: MilestoneCategory;
  icon: MilestoneIcon;
  ladder: string;
  unit: string;
  unlocked: boolean;
  /** current / target, 0..1. */
  pct: number;
}

/* ---------------- timelines ---------------- */

const byDate = <T extends { date: string }>(a: T, b: T) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Running sum of (date, amount) events, one point per date. */
export function cumulative(events: { date: string; amount: number }[]): Pt[] {
  const out: Pt[] = [];
  let sum = 0;
  for (const e of [...events].sort(byDate)) {
    sum += e.amount;
    const last = out.at(-1);
    if (last && last.date === e.date) last.value = sum;
    else out.push({ date: e.date, value: sum });
  }
  return out;
}

/** Running maximum of (date, value) samples; only points where the max goes up. */
export function runningMax(samples: Pt[]): Pt[] {
  const out: Pt[] = [];
  let best = -Infinity;
  for (const s of [...samples].sort(byDate)) {
    if (s.value > best) {
      best = s.value;
      const last = out.at(-1);
      if (last && last.date === s.date) last.value = best;
      else out.push({ date: s.date, value: best });
    }
  }
  return out;
}

const lastValue = (pts: Pt[]) => pts.at(-1)?.value ?? 0;
const crossedAt = (pts: Pt[], target: number) => pts.find((p) => p.value >= target - 1e-9)?.date;

function prog(pts: Pt[], target: number): MilestoneProgress {
  const p: MilestoneProgress = { current: lastValue(pts), target };
  const d = crossedAt(pts, target);
  if (d) p.date = d;
  return p;
}

/**
 * Dates of PRs for one lift, one per exposure with at least one PR set — the same rule as
 * `sessionPrs` (first-ever exposure has none; earlier sets in a session count as prior),
 * done incrementally so the whole history is a single pass.
 */
export function prDates(history: Exposure[]): string[] {
  const out: string[] = [];
  let best = 0; // best e1RM so far
  const repsAt = new Map<number, number>(); // weight → most reps done at it
  let seen = false;
  for (const x of history) {
    let hit = false;
    const first = !seen;
    for (const s of x.sets) {
      if (!s.done || s.reps <= 0) continue;
      if (!first) {
        let repsAtOrAbove = 0;
        for (const [w, r] of repsAt) if (w >= s.weightKg && r > repsAtOrAbove) repsAtOrAbove = r;
        const e = e1rm(s.weightKg, s.reps);
        if ((s.weightKg > 0 && e > best) || s.reps > repsAtOrAbove) hit = true;
      }
      best = Math.max(best, e1rm(s.weightKg, s.reps));
      repsAt.set(s.weightKg, Math.max(repsAt.get(s.weightKg) ?? 0, s.reps));
      seen = true;
    }
    if (hit) out.push(x.date);
  }
  return out;
}

export const PLATE_KG = [60, 100, 140] as const;
export const PLATE_LB = [135, 225, 315] as const;
const plateLoad = (unit: Unit, n: number) => (unit === 'lb' ? PLATE_LB : PLATE_KG)[n - 1]!;

/** Week streak timeline: running best of consecutive ≥ 70 weeks (an unfinished week only adds). */
function streakTimeline(weeks: MilestoneInput['weeks'], min: number): Pt[] {
  const samples: Pt[] = [];
  let run = 0;
  for (const w of weeks) {
    if (w.score >= min) {
      run++;
      samples.push({ date: w.date, value: run });
    } else if (w.final) run = 0;
  }
  return runningMax(samples);
}

export function milestoneContext(input: MilestoneInput): MilestoneCtx {
  const e1rmMap = new Map<string, Pt[]>();
  const plateSamples = new Map<number, Pt[]>([[1, []], [2, []], [3, []]]);
  const prEvents: { date: string; amount: number }[] = [];
  for (const l of input.lifts) {
    e1rmMap.set(l.id, runningMax(l.history.map((x) => ({ date: x.date, value: bestE1rm(x, l.kind) })).filter((p) => p.value > 0)));
    for (const d of prDates(l.history)) prEvents.push({ date: d, amount: 1 });
    if (l.kind === 'barbell') {
      for (const x of l.history) {
        const heaviest = x.sets.reduce((m, s) => (s.done && s.reps > 0 ? Math.max(m, s.weightKg) : m), 0);
        if (heaviest <= 0) continue;
        for (const n of [1, 2, 3]) plateSamples.get(n)!.push({ date: x.date, value: heaviest / plateLoad(l.unit, n) });
      }
    }
  }
  const plates = new Map([...plateSamples].map(([n, s]) => [n, runningMax(s)] as const));

  const ctx: MilestoneCtx = {
    input,
    e1rm: e1rmMap,
    plates,
    prs: cumulative(prEvents),
    sets: cumulative(input.sessions.map((s) => ({ date: s.date, amount: s.sets }))),
    sessions: cumulative(input.sessions.map((s) => ({ date: s.date, amount: 1 }))),
    z2Hours: cumulative(input.rides.filter((r) => r.type === 'z2').map((r) => ({ date: r.date, amount: r.minutes / 60 }))),
    keyRides: cumulative(input.rides.filter((r) => r.type === 'tempo' || r.type === 'vo2').map((r) => ({ date: r.date, amount: 1 }))),
    streak: streakTimeline(input.weeks, 70),
    eliteWeeks: cumulative(input.weeks.filter((w) => w.score >= 90).map((w) => ({ date: w.date, amount: 1 }))),
  };

  const g = input.weightGoal;
  if (g) {
    const trend = [...input.trend].sort(byDate);
    const from = g.startDate ? trend.filter((p) => p.date >= g.startDate!) : trend;
    const start = g.startKg ?? (g.startDate ? [...trend].reverse().find((p) => p.date <= g.startDate!)?.trend : undefined) ?? from[0]?.trend;
    if (start !== undefined && Math.abs(g.targetKg - start) >= 0.1) {
      const dir = g.targetKg > start ? 1 : -1;
      ctx.weight = {
        dir, start, target: g.targetKg, distance: Math.abs(g.targetKg - start),
        progress: runningMax(from.map((p) => ({ date: p.date, value: Math.round((p.trend - start) * dir * 100) / 100 }))),
      };
    }
  }
  return ctx;
}

/* ---------------- catalogue ---------------- */

export const BIG_LIFTS: { id: string; short: string }[] = [
  { id: 'bench', short: 'Bench' },
  { id: 'squat', short: 'Squat' },
  { id: 'ohp', short: 'OHP' },
  { id: 'rdl', short: 'RDL' },
  { id: 'row', short: 'Row' },
];
export const STRENGTH_KG = [60, 80, 100, 120, 140];
export const STRENGTH_LB = [135, 185, 225, 275, 315];

const n = (v: number) => v.toLocaleString('en-US');

export function catalogue(ctx: MilestoneCtx): MilestoneDef[] {
  const defs: MilestoneDef[] = [];
  const { input } = ctx;

  // Strength: e1RM tiers for the big lifts that have history, in the lift's own unit.
  for (const big of BIG_LIFTS) {
    const lift = input.lifts.find((l) => l.id === big.id);
    if (!lift || lift.history.length === 0) continue;
    const tiers = lift.unit === 'lb' ? STRENGTH_LB : STRENGTH_KG;
    for (const t of tiers) {
      defs.push({
        id: `e1rm-${big.id}-${t}${lift.unit}`,
        title: `${big.short} ${t} ${lift.unit}`,
        description: `${lift.name}: estimated 1RM of ${t} ${lift.unit}.`,
        category: 'strength', icon: 'strength', ladder: `e1rm-${big.id}`, unit: lift.unit,
        progress: (c) => prog(c.e1rm.get(big.id) ?? [], t),
      });
    }
  }

  // Plate clubs: a barbell set actually lifted (any reps).
  const pu = input.unit;
  for (const plates of [1, 2, 3]) {
    const load = plateLoad(pu, plates);
    defs.push({
      id: `plates-${plates}`,
      title: `${plates} plate${plates > 1 ? 's' : ''} club`,
      description: `Lift ${load} ${pu} on a barbell — ${plates} plate${plates > 1 ? 's' : ''} a side.`,
      category: 'strength', icon: 'plate', ladder: 'plates', unit: pu,
      progress: (c) => {
        const pts = c.plates.get(plates) ?? [];
        const p = prog(pts, 1);
        return { ...p, current: Math.round(p.current * load * 10) / 10, target: load };
      },
    });
  }

  for (const t of [1, 10, 25, 50]) {
    defs.push({
      id: `prs-${t}`,
      title: t === 1 ? 'First PR' : `${t} PRs`,
      description: t === 1 ? 'Beat a previous best.' : `Set ${t} personal records.`,
      category: 'strength', icon: 'pr', ladder: 'prs', unit: 'PRs',
      progress: (c) => prog(c.prs, t),
    });
  }

  // Volume
  for (const t of [100, 500, 1000, 2500]) {
    defs.push({
      id: `sets-${t}`, title: `${n(t)} sets`, description: `${n(t)} working sets done.`,
      category: 'volume', icon: 'sets', ladder: 'sets', unit: 'sets',
      progress: (c) => prog(c.sets, t),
    });
  }
  for (const t of [10, 50, 100]) {
    defs.push({
      id: `sessions-${t}`, title: `${t} sessions`, description: `${t} lifting sessions finished.`,
      category: 'volume', icon: 'sessions', ladder: 'sessions', unit: 'sessions',
      progress: (c) => prog(c.sessions, t),
    });
  }

  // Riding
  for (const t of [10, 50, 100, 250]) {
    defs.push({
      id: `z2-${t}h`, title: `${t} h of Z2`, description: `${t} hours of zone 2 riding.`,
      category: 'riding', icon: 'z2', ladder: 'z2', unit: 'h',
      progress: (c) => prog(c.z2Hours, t),
    });
  }
  for (const t of [1, 10, 25]) {
    defs.push({
      id: `key-${t}`, title: t === 1 ? 'First key ride' : `${t} key rides`,
      description: t === 1 ? 'A tempo or VO2 session in the books.' : `${t} tempo or VO2 sessions.`,
      category: 'riding', icon: 'key', ladder: 'key', unit: 'rides',
      progress: (c) => prog(c.keyRides, t),
    });
  }

  // Consistency
  for (const t of [4, 12, 26, 52]) {
    defs.push({
      id: `streak-${t}`, title: `${t}-week streak`, description: `${t} weeks in a row scoring 70+.`,
      category: 'consistency', icon: 'streak', ladder: 'streak', unit: 'wk',
      progress: (c) => prog(c.streak, t),
    });
  }
  defs.push({
    id: 'elite-1', title: 'Elite week', description: 'Score 90+ in a week.',
    category: 'consistency', icon: 'elite', ladder: 'elite', unit: 'wk',
    progress: (c) => prog(c.eliteWeeks, 1),
  });

  // Body: every 2 kg toward the weight goal, then the goal itself.
  const w = ctx.weight;
  if (w) {
    const verb = w.dir < 0 ? 'down' : 'up';
    const goalKey = `body-${verb}-${w.target}`;
    for (let kg = 2; kg < w.distance - 1e-9; kg += 2) {
      defs.push({
        id: `${goalKey}-${kg}`, title: `${kg} kg ${verb}`, description: `Trend weight ${kg} kg ${verb} toward ${w.target} kg.`,
        category: 'body', icon: 'body', ladder: goalKey, unit: 'kg',
        progress: (c) => {
          const p = prog(c.weight?.progress ?? [], kg);
          return { ...p, current: Math.max(0, p.current) };
        },
      });
    }
    defs.push({
      id: `${goalKey}-reached`, title: 'Goal weight', description: `Trend weight reached ${w.target} kg.`,
      category: 'body', icon: 'goal', ladder: `${goalKey}-goal`, unit: 'kg',
      progress: (c) => {
        const d = c.weight?.distance ?? 0;
        // Trend is rounded to grams; allow 50 g so the last few grams don't hold the goal back.
        const p = prog(c.weight?.progress ?? [], d - 0.05);
        return { ...p, current: Math.max(0, Math.min(d, p.current)), target: Math.round(d * 10) / 10 };
      },
    });
  }
  return defs;
}

/* ---------------- evaluation ---------------- */

export function evaluateMilestones(input: MilestoneInput): Milestone[] {
  const ctx = milestoneContext(input);
  const out = catalogue(ctx).map((d): Milestone => {
    const p = d.progress(ctx);
    const unlocked = p.current >= p.target - 1e-9 || p.date !== undefined;
    const m: Milestone = {
      id: d.id, title: d.title, description: d.description, category: d.category, icon: d.icon, ladder: d.ladder, unit: d.unit,
      current: p.current, target: p.target, unlocked,
      pct: unlocked ? 1 : p.target > 0 ? Math.max(0, Math.min(1, p.current / p.target)) : 0,
    };
    if (unlocked && p.date) m.date = p.date;
    return m;
  });
  return sortMilestones(out);
}

/** Unlocked first (most recent first, undated last), then locked by progress. */
export function sortMilestones(ms: Milestone[]): Milestone[] {
  return [...ms].sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    if (a.unlocked) {
      if (a.date && b.date && a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (!!a.date !== !!b.date) return a.date ? -1 : 1;
      return 0;
    }
    return b.pct - a.pct;
  });
}

/** For the trophy wall: every unlocked milestone plus only the next locked tier of each ladder. */
export function visibleMilestones(ms: Milestone[]): Milestone[] {
  const nextLocked = new Map<string, Milestone>();
  for (const m of ms) {
    if (m.unlocked) continue;
    const cur = nextLocked.get(m.ladder);
    if (!cur || m.target < cur.target) nextLocked.set(m.ladder, m);
  }
  return ms.filter((m) => m.unlocked || nextLocked.get(m.ladder) === m);
}

/** Unlocked milestones not celebrated yet (none while `celebrated` is unset: first run). */
export function pendingCelebrations(ms: Milestone[], celebrated: string[] | undefined): Milestone[] {
  if (!celebrated) return [];
  const seen = new Set(celebrated);
  return ms.filter((m) => m.unlocked && !seen.has(m.id));
}

/** Ids unlocked in `after` but not in `before`. */
export function newlyUnlocked(before: Milestone[], after: Milestone[]): Milestone[] {
  const was = new Set(before.filter((m) => m.unlocked).map((m) => m.id));
  return after.filter((m) => m.unlocked && !was.has(m.id));
}
