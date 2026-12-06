import { nextTarget, type Target } from '../domain/progression';
import type { ExerciseRule, Exposure, KeyRideType } from '../domain/types';
import { convert, roundLoad, type Unit } from '../domain/units';
import { toISODate } from '../domain/week';
import type { Exercise, Ride, TemplateItem, Workout, WorkoutItem } from './schema';

export const isFinished = (w: Workout) => w.endedAt !== undefined;

export function ruleOf(e: Exercise): ExerciseRule {
  return { increment: e.increment, progression: e.progression, kind: e.kind };
}

export const unitOf = (e: Pick<Exercise, 'unit'> | undefined): Unit => e?.unit ?? 'kg';

/**
 * One exposure per finished workout that contains the exercise, oldest first.
 * Weights (and bodyweight) are converted to `unit`.
 */
export function exposuresFor(workouts: Workout[], exerciseId: string, unit: Unit = 'kg'): Exposure[] {
  const out: Exposure[] = [];
  for (const w of [...workouts].filter(isFinished).sort((a, b) => a.startedAt - b.startedAt)) {
    const sets = w.items
      .filter((i) => i.exerciseId === exerciseId)
      .flatMap((i) => i.log.map((s) => ({ ...s, weightKg: roundLoad(convert(s.weightKg, i.unit ?? 'kg', unit), unit) })));
    if (sets.length === 0 || !sets.some((s) => s.done)) continue;
    const e: Exposure = { date: toISODate(new Date(w.startedAt)), sets };
    if (w.bodyweightKg !== undefined) e.bodyweightKg = convert(w.bodyweightKg, 'kg', unit);
    out.push(e);
  }
  return out;
}

/** Next target per template item, from finished workout history. */
export function targetsFor(items: TemplateItem[], exercises: Map<string, Exercise>, workouts: Workout[], cut: boolean): Target[] {
  return items.map((item) => {
    const e = exercises.get(item.exerciseId);
    if (!e) return { weightKg: 0, reps: item.repMin, reason: 'first' };
    const history = exposuresFor(workouts, item.exerciseId, unitOf(e));
    if (history.length === 0 && e.baseline) return { weightKg: e.baseline, reps: item.repMin, reason: 'first' };
    return nextTarget(history, item, ruleOf(e), { cut });
  });
}

export function lastLegsAt(workouts: Workout[]): Date | undefined {
  const t = workouts.filter((w) => isFinished(w) && w.legDay).reduce((m, w) => Math.max(m, w.endedAt ?? 0), 0);
  return t ? new Date(t) : undefined;
}

/** Type of the most recent key ride; defaults to vo2 so the first suggestion is tempo. */
export function lastKeyType(rides: Ride[]): KeyRideType {
  const keys = rides.filter((r) => r.type === 'tempo' || r.type === 'vo2').sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = keys.at(-1);
  return last?.type === 'tempo' ? 'tempo' : 'vo2';
}

/** "A1", "A2", "B1"… for superset items; "" for straight sets. */
export function supersetLabels(items: Pick<TemplateItem, 'group'>[]): string[] {
  const counts: Record<string, number> = {};
  return items.map((i) => {
    if (!i.group) return '';
    counts[i.group] = (counts[i.group] ?? 0) + 1;
    return `${i.group}${counts[i.group]}`;
  });
}

/**
 * The set to do next: the first exercise with open sets, except inside a superset, where the
 * pair alternates (the group member with the fewest ticked sets goes next, earliest first).
 */
export function nextSet(items: Pick<WorkoutItem, 'group' | 'log'>[]): { item: number; set: number } | undefined {
  const open = (i: number) => items[i]!.log.findIndex((s) => !s.done);
  const first = items.findIndex((_, i) => open(i) >= 0);
  if (first < 0) return undefined;
  const g = items[first]!.group;
  let best = first;
  if (g) {
    const done = (i: number) => items[i]!.log.filter((s) => s.done).length;
    for (let i = 0; i < items.length; i++) {
      if (items[i]!.group !== g || open(i) < 0) continue;
      if (done(i) < done(best)) best = i;
    }
  }
  return { item: best, set: open(best) };
}

export function estMinutes(items: TemplateItem[]): number {
  // ~45 s per set + rest; supersets share rest across the pair.
  let sec = 0;
  const seen = new Set<string>();
  for (const i of items) {
    sec += i.sets * 45;
    if (!i.group) sec += i.sets * i.restSec;
    else if (!seen.has(i.group)) {
      seen.add(i.group);
      sec += i.sets * i.restSec;
    }
  }
  return Math.round(sec / 60 / 5) * 5;
}
