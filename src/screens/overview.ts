import { cutWarning, type Target } from '../domain/progression';
import { current } from '../domain/queue';
import {
  calorieTarget, cutGuardrail, dayCalorieAdjust, estimateTdee, fallbackTdee, macros, weeklyRatePct, weightTrend, type TrendPoint,
} from '../domain/nutrition';
import { bestE1rm } from '../domain/e1rm';
import { evaluateGoal, type GoalEval, type SeriesPoint } from '../domain/goals';
import { reviewWeekOf, weeklyReview, type WeekReview } from '../domain/review';
import { suggestRide, summarizeWeek, type RideSuggestion } from '../domain/rides';
import { convert, type Unit } from '../domain/units';
import { daysBetween, isSameWeek, toISODate } from '../domain/week';
import { exposuresFor, isFinished, lastKeyType, lastLegsAt, targetsFor, unitOf } from '../db/derive';
import type { AppSettings, DayLog, Exercise, Ride, SessionTemplate, Workout } from '../db/schema';
import { useDays, useExercises, useRides, useSettings, useTemplates, useWorkouts } from '../store';

export interface Overview {
  now: Date;
  today: string;
  settings: AppSettings;
  templates: SessionTemplate[];
  exercises: Map<string, Exercise>;
  workouts: Workout[];
  rides: Ride[];
  days: DayLog[];
  active?: Workout;
  next?: SessionTemplate;
  nextTargets: Target[];
  ride: RideSuggestion;
  week: { z2Minutes: number; keyRides: number; lifts: number };
  trend: TrendPoint[];
  trendKg?: number;
  tdee?: { value: number; adaptive: boolean };
  kcalTarget?: number;
  kcalToday?: number; // target adjusted for today's day type
  macros?: { proteinG: number; fatG: number; carbG: number };
  ratePct: number | null;
  strengthWarn: boolean;
  guardrail: boolean;
  phaseWeek: number;
  todayLog?: DayLog;
  goals: GoalView[];
  review: WeekReview;
}

export interface GoalView {
  key: string;
  kind: 'weight' | 'lift';
  name: string;
  unit: Unit;
  target: number;
  targetDate?: string;
  /** Trend weight or per-session best e1RM, oldest first. */
  series: SeriesPoint[];
  e: GoalEval;
}

/** Goals with their current value, progress and projection. */
export function goalViews(
  settings: AppSettings,
  exercises: Map<string, Exercise>,
  finished: Workout[],
  trend: TrendPoint[],
  today: string,
): GoalView[] {
  const out: GoalView[] = [];
  const g = settings.goals;
  if (!g) return out;
  if (g.weight) {
    const w = g.weight;
    const series = trend.map((p) => ({ date: p.date, value: p.trend }));
    const v: GoalView = {
      key: 'weight', kind: 'weight', name: 'Body weight', unit: 'kg', target: w.targetKg, series,
      e: evaluateGoal({
        series, target: w.targetKg, today,
        ...(w.startKg !== undefined ? { start: w.startKg } : {}),
        ...(w.startDate ? { startDate: w.startDate } : {}),
        ...(w.date ? { targetDate: w.date } : {}),
      }),
    };
    if (w.date) v.targetDate = w.date;
    out.push(v);
  }
  for (const l of g.lifts) {
    const ex = exercises.get(l.exerciseId);
    const unit = unitOf(ex);
    const conv = (x: number) => Math.round(convert(x, l.unit ?? unit, unit) * 10) / 10;
    const target = conv(l.target);
    const series = ex
      ? exposuresFor(finished, ex.id, unit).map((x) => ({ date: x.date, value: bestE1rm(x, ex.kind) })).filter((p) => p.value > 0)
      : [];
    // Best of the last 3 sessions: rep-range work makes single-session e1RM noisy.
    const recent = series.slice(-3).map((p) => p.value);
    const current = recent.length ? Math.max(...recent) : undefined;
    const v: GoalView = {
      key: l.id, kind: 'lift', name: ex?.name ?? 'Unknown exercise', unit, target, series,
      e: evaluateGoal({
        series, target, today,
        ...(current !== undefined ? { current } : {}),
        ...(l.start !== undefined ? { start: conv(l.start) } : {}),
        ...(l.startDate ? { startDate: l.startDate } : {}),
        ...(l.date ? { targetDate: l.date } : {}),
      }),
    };
    if (l.date) v.targetDate = l.date;
    out.push(v);
  }
  return out;
}

export function computeOverview(
  settings: AppSettings,
  templates: SessionTemplate[],
  exerciseList: Exercise[],
  workouts: Workout[],
  rides: Ride[],
  days: DayLog[],
  now = new Date(),
): Overview {
  const today = toISODate(now);
  const exercises = new Map(exerciseList.map((e) => [e.id, e]));
  const finished = workouts.filter(isFinished);
  const active = workouts.find((w) => !isFinished(w));
  const next = templates.find((t) => t.id === current(settings.queue));
  const cut = settings.phase === 'cut';
  const nextTargets = next ? targetsFor(next.items, exercises, workouts, cut) : [];

  const liftedToday = workouts.some((w) => toISODate(new Date(w.startedAt)) === today);
  const ride = suggestRide({
    now,
    rides,
    targets: { z2MinutesPerWeek: settings.z2MinutesPerWeek, keyRidesPerWeek: settings.keyRidesPerWeek },
    lastLegsAt: lastLegsAt(workouts),
    liftingToday: liftedToday,
    nextIsLegs: next?.legDay ?? false,
    lastKeyType: lastKeyType(rides),
    minHoursAfterLegs: settings.minHoursAfterLegs,
  });
  const rideWeek = summarizeWeek(rides, now);
  const lifts = finished.filter((w) => isSameWeek(new Date(w.startedAt), now)).length;

  const trend = weightTrend(days);
  const trendKg = trend.at(-1)?.trend;
  const adaptive = estimateTdee(days);
  const tdee = adaptive ? { value: adaptive.tdee, adaptive: true } : trendKg ? { value: fallbackTdee(trendKg), adaptive: false } : undefined;
  const kcalTarget = tdee ? calorieTarget(tdee.value, settings.phase) : undefined;
  const kcalToday = kcalTarget !== undefined ? kcalTarget + dayCalorieAdjust(ride.kind === 'key' ? 'key' : 'normal') : undefined;
  const m = kcalTarget !== undefined && trendKg ? macros(kcalTarget, trendKg, settings.proteinGPerKg, settings.fatGPerKg) : undefined;

  const recentTrend = trend.filter((p) => daysBetween(p.date, today) <= 14);
  const ratePct = weeklyRatePct(recentTrend);
  const histories = exerciseList.map((e) => exposuresFor(finished, e.id)).filter((h) => h.length >= 2);
  const strengthWarn = cut && cutWarning(histories);
  const guardrail = cut && cutGuardrail(ratePct ?? 0, strengthWarn);

  const goals = goalViews(settings, exercises, finished, trend, today);
  const review = weeklyReview({
    now,
    weekOf: reviewWeekOf(now),
    liftDates: finished.map((w) => toISODate(new Date(w.startedAt))),
    rides,
    days,
    trend,
    lifts: exerciseList.map((e) => ({ name: e.name, kind: e.kind, history: exposuresFor(finished, e.id, unitOf(e)) })).filter((l) => l.history.length > 0),
    targets: {
      z2MinutesPerWeek: settings.z2MinutesPerWeek,
      keyRidesPerWeek: settings.keyRidesPerWeek,
      ...(kcalTarget !== undefined ? { kcal: kcalTarget } : {}),
      ...(m ? { proteinG: m.proteinG } : {}),
    },
  });

  const out: Overview = {
    now, today, settings, templates, exercises, workouts, rides, days, nextTargets, ride,
    week: { ...rideWeek, lifts }, trend, ratePct, strengthWarn, guardrail, goals, review,
    phaseWeek: Math.max(1, Math.floor(daysBetween(settings.phaseStart, today) / 7) + 1),
  };
  if (active) out.active = active;
  if (next) out.next = next;
  if (trendKg !== undefined) out.trendKg = trendKg;
  if (tdee) out.tdee = tdee;
  if (kcalTarget !== undefined) out.kcalTarget = kcalTarget;
  if (kcalToday !== undefined) out.kcalToday = kcalToday;
  if (m) out.macros = m;
  const todayLog = days.find((d) => d.date === today);
  if (todayLog) out.todayLog = todayLog;
  return out;
}

export function useOverview(): Overview | undefined {
  const s = useSettings();
  const t = useTemplates();
  const e = useExercises();
  const w = useWorkouts();
  const r = useRides();
  const d = useDays();
  if (!s || !t || !e || !w || !r || !d) return undefined;
  return computeOverview(s, t, e, w, r, d);
}
