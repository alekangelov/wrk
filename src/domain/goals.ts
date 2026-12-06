import { daysBetween, parseISODate, toISODate } from './week';

/** One value per date, e.g. a weight-trend point or a session's best e1RM. */
export interface SeriesPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

export interface ProjectionOptions {
  /** Only points this many days back from `today` are used. */
  windowDays?: number;
  minPoints?: number;
  /** First and last point in the window must be at least this far apart. */
  minSpanDays?: number;
  /** Projections further out than this are treated as "not moving". */
  maxDays?: number;
}

const DEFAULTS: Required<ProjectionOptions> = { windowDays: 42, minPoints: 4, minSpanDays: 10, maxDays: 730 };

export interface Projection {
  eta: string; // YYYY-MM-DD
  days: number; // from today
  perWeek: number; // fitted change per week
}

export type GoalStatus = 'reached' | 'on-pace' | 'off-track' | 'need-data';
export type GoalPace = 'ahead' | 'on-track' | 'behind';

export interface GoalEval {
  start?: number;
  current?: number;
  target: number;
  /** 0..1 from start to target. */
  progress: number;
  status: GoalStatus;
  eta?: string;
  perWeek?: number;
  /** Only when the goal has a target date. */
  pace?: GoalPace;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function isReached(start: number, current: number, target: number): boolean {
  return target >= start ? current >= target : current <= target;
}

/** Fraction of the way from start to target; works for losing and gaining. */
export function goalProgress(start: number, current: number, target: number): number {
  if (start === target) return 1;
  return clamp01((current - start) / (target - start));
}

/** Least-squares line. Null with fewer than 2 distinct x values. */
export function linearFit(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

const byDate = (a: SeriesPoint, b: SeriesPoint) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Fit over the recent window, x = days relative to today (so intercept = fitted value today). */
function fitRecent(series: SeriesPoint[], today: string, o: Required<ProjectionOptions>) {
  const recent = series
    .filter((p) => {
      const d = daysBetween(p.date, today);
      return d >= 0 && d <= o.windowDays;
    })
    .sort(byDate);
  const first = recent[0];
  const last = recent.at(-1);
  if (!first || !last || recent.length < o.minPoints) return null;
  if (daysBetween(first.date, last.date) < o.minSpanDays) return null;
  return linearFit(recent.map((p) => ({ x: daysBetween(today, p.date), y: p.value })));
}

const addDays = (iso: string, n: number) => {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

/**
 * "On pace for <date>": linear regression over the last ~6 weeks, extended to the target.
 * Null when there isn't enough data, the trend points away from the target, or it is too slow to matter.
 */
export function projectGoal(
  series: SeriesPoint[],
  target: number,
  today: string,
  opts: ProjectionOptions = {},
  current?: number,
): Projection | null {
  const o = { ...DEFAULTS, ...opts };
  const fit = fitRecent(series, today, o);
  const cur = current ?? [...series].sort(byDate).at(-1)?.value;
  if (!fit || cur === undefined) return null;
  const remaining = target - cur;
  if (remaining === 0) return { eta: today, days: 0, perWeek: fit.slope * 7 };
  if (fit.slope === 0 || Math.sign(fit.slope) !== Math.sign(remaining)) return null;
  const days = Math.max(0, Math.ceil((target - fit.intercept) / fit.slope));
  if (days > o.maxDays) return null;
  return { eta: addDays(today, days), days, perWeek: fit.slope * 7 };
}

/** Days of slack either side of the target date that still count as on track. */
const ON_TRACK_DAYS = 7;

export function evaluateGoal(input: {
  series: SeriesPoint[];
  target: number;
  today: string;
  start?: number;
  startDate?: string;
  current?: number;
  targetDate?: string;
  opts?: ProjectionOptions;
}): GoalEval {
  const { target, today, targetDate } = input;
  const sorted = [...input.series].sort(byDate);
  const current = input.current ?? sorted.at(-1)?.value;
  const fromStart = input.startDate ? sorted.find((p) => p.date >= input.startDate!) : sorted[0];
  const start = input.start ?? fromStart?.value ?? current;
  if (current === undefined || start === undefined) {
    const out: GoalEval = { target, progress: 0, status: 'need-data' };
    if (start !== undefined) out.start = start;
    return out;
  }
  const base = { start, current, target, progress: goalProgress(start, current, target) };
  if (isReached(start, current, target)) return { ...base, progress: 1, status: 'reached' };

  const o = { ...DEFAULTS, ...input.opts };
  const overdue = targetDate !== undefined && targetDate < today;
  if (!fitRecent(sorted, today, o)) {
    const out: GoalEval = { ...base, status: 'need-data' };
    if (overdue) out.pace = 'behind';
    return out;
  }
  const p = projectGoal(sorted, target, today, o, current);
  if (!p) {
    const out: GoalEval = { ...base, status: 'off-track' };
    if (targetDate) out.pace = 'behind';
    return out;
  }
  const out: GoalEval = { ...base, status: 'on-pace', eta: p.eta, perWeek: p.perWeek };
  if (targetDate) {
    const diff = daysBetween(targetDate, p.eta); // > 0 = later than wanted
    out.pace = overdue || diff > ON_TRACK_DAYS ? 'behind' : diff < -ON_TRACK_DAYS ? 'ahead' : 'on-track';
  }
  return out;
}
