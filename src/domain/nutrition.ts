import type { DayEntry, Phase } from './types';
import { daysBetween } from './week';

export interface TrendPoint {
  date: string;
  trend: number;
}

const KCAL_PER_KG = 7700;
const WINDOW_DAYS = 21;
const MIN_INTAKE_DAYS = 14;

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function weightTrend(entries: DayEntry[], alpha = 0.1): TrendPoint[] {
  const out: TrendPoint[] = [];
  let t: number | undefined;
  for (const e of [...entries].sort(byDate)) {
    if (e.weightKg === undefined) continue;
    t = t === undefined ? e.weightKg : t + alpha * (e.weightKg - t);
    out.push({ date: e.date, trend: Math.round(t * 1000) / 1000 });
  }
  return out;
}

export function estimateTdee(
  entries: DayEntry[],
  opts: { alpha?: number } = {},
): { tdee: number; daysUsed: number } | null {
  const sorted = [...entries].sort(byDate);
  const lastDate = sorted.at(-1)?.date;
  if (!lastDate) return null;

  const trend = weightTrend(sorted, opts.alpha ?? 0.1);
  const inWindow = <T extends { date: string }>(x: T) => daysBetween(x.date, lastDate) < WINDOW_DAYS;

  const intake = sorted.filter(inWindow).filter((e) => e.kcal !== undefined);
  if (intake.length < MIN_INTAKE_DAYS) return null;

  const tw = trend.filter(inWindow);
  const first = tw[0];
  const last = tw.at(-1);
  if (!first || !last || first.date === last.date) return null;

  const span = daysBetween(first.date, last.date);
  const avgKcal = intake.reduce((s, e) => s + (e.kcal ?? 0), 0) / intake.length;
  const tdee = avgKcal - ((last.trend - first.trend) * KCAL_PER_KG) / span;
  return { tdee: Math.round(tdee / 5) * 5, daysUsed: intake.length };
}

export function fallbackTdee(trendWeightKg: number): number {
  return Math.round(trendWeightKg * 33);
}

export function calorieTarget(tdee: number, phase: Phase): number {
  const delta = phase === 'cut' ? -400 : phase === 'bulk' ? 250 : 0;
  return Math.round((tdee + delta) / 10) * 10;
}

export function macros(
  kcal: number,
  trendWeightKg: number,
  proteinGPerKg: number,
  fatGPerKg: number,
): { proteinG: number; fatG: number; carbG: number } {
  const proteinG = Math.round(trendWeightKg * proteinGPerKg);
  const fatG = Math.round(trendWeightKg * fatGPerKg);
  const carbG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, fatG, carbG };
}

export type DayKind = 'key' | 'long' | 'normal' | 'off';

export function dayCalorieAdjust(kind: DayKind): number {
  return kind === 'key' || kind === 'long' ? 250 : kind === 'off' ? -250 : 0;
}

/** % bodyweight change per week between first and last trend points. */
export function weeklyRatePct(trend: TrendPoint[]): number | null {
  const first = trend[0];
  const last = trend.at(-1);
  if (!first || !last || first.date === last.date) return null;
  const span = daysBetween(first.date, last.date);
  return ((last.trend - first.trend) / first.trend) * 100 * (7 / span);
}

export function cutGuardrail(ratePctPerWeek: number, strengthWarning: boolean): boolean {
  return ratePctPerWeek < -1 || strengthWarning;
}
