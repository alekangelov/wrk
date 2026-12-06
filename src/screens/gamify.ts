import { useEffect, useMemo } from 'react';
import { evaluateMilestones, type Milestone } from '../domain/milestones';
import type { TrendPoint } from '../domain/nutrition';
import { indexScoreInput, plannedLifts, scoreHistory, scoreWeek, weekStreak, type Streak, type WeekScore } from '../domain/score';
import { toISODate } from '../domain/week';
import { exposuresFor, isFinished, unitOf } from '../db/derive';
import type { AppSettings, DayLog, Exercise, Ride, Workout } from '../db/schema';
import { repo } from '../store';
import type { Overview } from './overview';

export interface Gamify {
  /** Current (unfinished) week. */
  week: WeekScore;
  /** All completed weeks since the first data, oldest first. */
  history: WeekScore[];
  streak: Streak;
  /** Sorted: unlocked (newest first), then locked by progress. */
  milestones: Milestone[];
}

export interface GamifyData {
  now: Date;
  settings: AppSettings;
  exercises: Map<string, Exercise>;
  workouts: Workout[];
  rides: Ride[];
  days: DayLog[];
  trend: TrendPoint[];
}

export function computeGamify(d: GamifyData): Gamify {
  const s = d.settings;
  const finished = d.workouts.filter(isFinished);
  const idx = indexScoreInput({
    now: d.now,
    liftDates: finished.map((w) => toISODate(new Date(w.startedAt))),
    rides: d.rides,
    days: d.days,
    trend: d.trend,
    targets: {
      liftsPerWeek: plannedLifts(s.queue.order.length),
      z2MinutesPerWeek: s.z2MinutesPerWeek,
      keyRidesPerWeek: s.keyRidesPerWeek,
      proteinGPerKg: s.proteinGPerKg,
    },
  });
  const week = scoreWeek(idx, d.now);
  const history = scoreHistory(idx);
  const streak = weekStreak(history, week);

  const lifts = [...d.exercises.values()]
    .map((e) => ({ id: e.id, name: e.name, kind: e.kind, unit: unitOf(e), history: exposuresFor(finished, e.id, unitOf(e)) }))
    .filter((l) => l.history.length > 0);
  const wg = s.goals?.weight;
  const milestones = evaluateMilestones({
    today: toISODate(d.now),
    lifts,
    sessions: finished.map((w) => ({
      date: toISODate(new Date(w.startedAt)),
      sets: w.items.reduce((n, i) => n + i.log.filter((x) => x.done).length, 0),
    })),
    rides: d.rides,
    trend: d.trend,
    ...(wg ? { weightGoal: { targetKg: wg.targetKg, ...(wg.startKg !== undefined ? { startKg: wg.startKg } : {}), ...(wg.startDate ? { startDate: wg.startDate } : {}) } } : {}),
    weeks: [...history.map((w) => ({ date: w.end, score: w.score, final: true })), { date: toISODate(d.now), score: week.score, final: false }],
    unit: s.defaultUnit ?? 'kg',
  });
  return { week, history, streak, milestones };
}

/** Memoised on the underlying data (live-query arrays keep their identity until data changes). */
export function useGamify(o: Overview): Gamify {
  const exKey = [...o.exercises.values()].map((e) => `${e.id}:${e.unit ?? ''}:${e.kind}`).join('|');
  const g = useMemo(() => computeGamify(o), [o.workouts, o.rides, o.days, o.settings, o.today, exKey]);
  useInitCelebrated(o.settings, g.milestones);
  return g;
}

/**
 * First run after milestones shipped: everything already unlocked counts as celebrated, silently,
 * so existing data doesn't open with a flood of trophies.
 */
let initStarted = false;
function useInitCelebrated(settings: AppSettings, milestones: Milestone[]) {
  const needed = settings.celebrated === undefined;
  useEffect(() => {
    if (!needed) {
      initStarted = false; // re-arm after a wipe / restore
      return;
    }
    if (initStarted) return;
    initStarted = true;
    void repo.markCelebrated(milestones.filter((m) => m.unlocked).map((m) => m.id));
  }, [needed, milestones]);
}
