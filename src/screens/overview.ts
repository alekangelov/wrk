import { cutWarning, type Target } from '../domain/progression';
import { current } from '../domain/queue';
import {
  calorieTarget, cutGuardrail, dayCalorieAdjust, estimateTdee, fallbackTdee, macros, weeklyRatePct, weightTrend, type TrendPoint,
} from '../domain/nutrition';
import { suggestRide, summarizeWeek, type RideSuggestion } from '../domain/rides';
import { daysBetween, isSameWeek, toISODate } from '../domain/week';
import { exposuresFor, isFinished, lastKeyType, lastLegsAt, targetsFor } from '../db/derive';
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

  const out: Overview = {
    now, today, settings, templates, exercises, workouts, rides, days, nextTargets, ride,
    week: { ...rideWeek, lifts }, trend, ratePct, strengthWarn, guardrail,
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
