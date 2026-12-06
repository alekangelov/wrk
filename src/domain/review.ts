import { bestE1rm } from './e1rm';
import type { TrendPoint } from './nutrition';
import { isStalled } from './progression';
import type { DayEntry, ExerciseKind, Exposure, RideLog } from './types';
import { dayIndex, startOfWeek, toISODate } from './week';

export interface ReviewLift {
  name: string;
  kind: ExerciseKind;
  /** Finished exposures, oldest first. */
  history: Exposure[];
}

export interface ReviewInput {
  now: Date;
  /** Any day inside the week to review (Mon–Sun). */
  weekOf: Date;
  /** Dates (YYYY-MM-DD) of finished lifting sessions. */
  liftDates: string[];
  rides: RideLog[];
  days: DayEntry[];
  trend: TrendPoint[];
  lifts: ReviewLift[];
  targets: { z2MinutesPerWeek: number; keyRidesPerWeek: number; kcal?: number; proteinG?: number };
}

export interface WeekStats {
  start: string;
  end: string;
  /** Days of the week that have happened (7 once the week is over). */
  elapsed: number;
  lifts: number;
  z2Minutes: number;
  keyRides: number;
  rideMinutes: number;
  avgKcal?: number;
  kcalDays: number;
  proteinDays: number;
  /** Days protein reached the target; undefined without a target. */
  proteinHit?: number;
  /** Change in trend weight over the week (kg). */
  weightChange?: number;
}

export type ReviewTone = 'good' | 'warn';

export interface WeekReview {
  /** The reviewed week is over. */
  final: boolean;
  week: WeekStats;
  prev: WeekStats;
  progressed: string[];
  stalled: string[];
  /** Z2 minutes behind pace (behind target once the week is over). ≤ 0 = on pace. */
  z2Behind: number;
  suggestion: string;
  tone: ReviewTone;
}

const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

/** The week a review should cover: last week on Mondays, otherwise this week. */
export function reviewWeekOf(now: Date): Date {
  return dayIndex(now) === 0 ? addDays(now, -7) : now;
}

/** Last trend value on or before `date`. */
const trendAt = (trend: TrendPoint[], date: string) => {
  let v: number | undefined;
  for (const p of trend) if (p.date <= date) v = p.trend;
  return v;
};

export function weekStats(input: ReviewInput, weekStart: Date): WeekStats {
  const start = toISODate(weekStart);
  const end = toISODate(addDays(weekStart, 6));
  const today = toISODate(input.now);
  const last = end < today ? end : today;
  const elapsed = end < today ? 7 : Math.max(0, Math.min(7, dayIndex(input.now) + 1));
  const inWeek = (d: string) => d >= start && d <= last;

  const rides = input.rides.filter((r) => inWeek(r.date));
  const days = input.days.filter((d) => inWeek(d.date));
  const kcal = days.filter((d) => d.kcal !== undefined);
  const protein = days.filter((d) => d.proteinG !== undefined);
  const pTarget = input.targets.proteinG;

  const out: WeekStats = {
    start,
    end,
    elapsed,
    lifts: input.liftDates.filter(inWeek).length,
    z2Minutes: rides.filter((r) => r.type === 'z2').reduce((s, r) => s + r.minutes, 0),
    keyRides: rides.filter((r) => r.type === 'tempo' || r.type === 'vo2').length,
    rideMinutes: rides.reduce((s, r) => s + r.minutes, 0),
    kcalDays: kcal.length,
    proteinDays: protein.length,
  };
  if (kcal.length) out.avgKcal = Math.round(kcal.reduce((s, d) => s + (d.kcal ?? 0), 0) / kcal.length);
  if (pTarget !== undefined) out.proteinHit = protein.filter((d) => (d.proteinG ?? 0) >= pTarget).length;
  const before = toISODate(addDays(weekStart, -1));
  const t0 = trendAt(input.trend, before);
  const t1 = trendAt(input.trend, last);
  if (t0 !== undefined && t1 !== undefined && t1 !== t0) out.weightChange = Math.round((t1 - t0) * 100) / 100;
  return out;
}

/** "OHP", "OHP and Row", "OHP, Row and Bench", "OHP, Row and 2 more". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

const best = (xs: Exposure[], kind: ExerciseKind) => xs.reduce((m, x) => Math.max(m, bestE1rm(x, kind)), 0);

export function weeklyReview(input: ReviewInput): WeekReview {
  const ws = startOfWeek(input.weekOf);
  const week = weekStats(input, ws);
  const prev = weekStats(input, addDays(ws, -7));
  const final = week.elapsed === 7 && week.end < toISODate(input.now);
  const prevStart = prev.start;

  const progressed: string[] = [];
  const stalled: string[] = [];
  for (const l of input.lifts) {
    const upTo = l.history.filter((x) => x.date <= week.end);
    const during = upTo.filter((x) => x.date >= week.start);
    const lastBefore = upTo.filter((x) => x.date < week.start).at(-1);
    if (during.length && lastBefore && best(during, l.kind) > bestE1rm(lastBefore, l.kind)) progressed.push(l.name);
    // Only flag lifts that are still being trained (seen this week or last).
    const recent = upTo.at(-1);
    if (recent && recent.date >= prevStart && isStalled(upTo)) stalled.push(l.name);
  }

  const z2Target = input.targets.z2MinutesPerWeek;
  const z2Behind = Math.round((z2Target * week.elapsed) / 7 - week.z2Minutes);

  const { suggestion, tone } = suggest(input, week, final, progressed, stalled, z2Behind);
  return { final, week, prev, progressed, stalled, z2Behind, suggestion, tone };
}

function suggest(
  input: ReviewInput,
  week: WeekStats,
  final: boolean,
  progressed: string[],
  stalled: string[],
  z2Behind: number,
): { suggestion: string; tone: ReviewTone } {
  const warn = (suggestion: string) => ({ suggestion, tone: 'warn' as const });
  const isSunday = !final && dayIndex(input.now) === 6;
  const t = input.targets;
  const dur = (min: number) => (min >= 120 ? `${Math.round(min / 6) / 10} h` : `${min} min`);

  if (week.elapsed >= 2 && week.lifts === 0 && week.rideMinutes === 0) {
    return warn(final ? 'Quiet week — line up your sessions and go again' : 'Nothing logged yet — get the first session in today');
  }
  if (stalled.length >= 2) return warn(`${joinNames(stalled)} stalled — take a deload week (−10%)`);
  if (t.z2MinutesPerWeek > 0 && z2Behind >= Math.max(45, t.z2MinutesPerWeek * 0.2)) {
    return warn(
      final
        ? `Z2 came up ${dur(z2Behind)} short — open the week with a long ride`
        : `Z2 is ${dur(z2Behind)} behind — add a long ride ${isSunday ? 'today' : 'Sunday'}`,
    );
  }
  if (week.keyRides < t.keyRidesPerWeek && (final || dayIndex(input.now) >= 5)) {
    return warn(final ? 'Missed the key ride — make it the first ride this week' : `Key ride still to do — get it in ${isSunday ? 'today' : 'this weekend'}`);
  }
  if (week.proteinHit !== undefined && week.proteinDays >= 3 && week.proteinHit < week.elapsed * 0.6) {
    return warn(`Protein hit ${week.proteinHit}/${week.elapsed} days — anchor every meal with it`);
  }
  if (t.kcal !== undefined && week.avgKcal !== undefined && week.kcalDays >= 3) {
    const d = week.avgKcal - t.kcal;
    if (Math.abs(d) > 250) {
      const n = Math.round(Math.abs(d) / 10) * 10;
      return warn(d > 0 ? `Calories ran ${n} over target — tighten up the evenings` : `Calories ran ${n} under target — fuel the work`);
    }
  }
  if (progressed.length) return { suggestion: `${joinNames(progressed)} up — keep it rolling`, tone: 'good' };
  return { suggestion: final || isSunday ? 'Great week — keep it rolling' : 'On track — keep it rolling', tone: 'good' };
}
