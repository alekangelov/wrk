import type { Exposure, ExerciseRule, Prescription } from './types';

export type TargetReason = 'first' | 'increase' | 'hold' | 'deload' | 'cut-hold';

export interface Target {
  weightKg: number;
  reps: number;
  reason: TargetReason;
}

export function roundTo(x: number, increment: number): number {
  return Number((Math.round(x / increment) * increment).toFixed(2));
}

const doneSets = (e: Exposure) => e.sets.filter((s) => s.done);

export function topWeight(e: Exposure): number {
  return doneSets(e).reduce((m, s) => Math.max(m, s.weightKg), 0);
}

export function totalReps(e: Exposure): number {
  return doneSets(e).reduce((t, s) => t + s.reps, 0);
}

/** Last 3 exposures at the same top weight with non-increasing total reps. */
export function isStalled(history: Exposure[]): boolean {
  if (history.length < 3) return false;
  const [a, b, c] = history.slice(-3) as [Exposure, Exposure, Exposure];
  const sameWeight = topWeight(a) === topWeight(b) && topWeight(b) === topWeight(c);
  const noRepGain = totalReps(b) <= totalReps(a) && totalReps(c) <= totalReps(b);
  return sameWeight && noRepGain;
}

export function nextTarget(
  history: Exposure[],
  p: Prescription,
  rule: ExerciseRule,
  opts: { cut: boolean },
): Target {
  const last = history.at(-1);
  if (!last) return { weightKg: 0, reps: p.repMin, reason: 'first' };

  const working = doneSets(last);
  const weight = topWeight(last);
  const goal = rule.progression === 'fixed' ? p.repMin : p.repMax;
  const complete = working.length >= p.sets;
  const allHit = complete && working.every((s) => s.reps >= goal);

  if (allHit) {
    if (opts.cut) return { weightKg: weight, reps: goal, reason: 'cut-hold' };
    return { weightKg: roundTo(weight + rule.increment, rule.increment), reps: p.repMin, reason: 'increase' };
  }

  if (!opts.cut && isStalled(history)) {
    return { weightKg: roundTo(weight * 0.9, rule.increment), reps: p.repMin, reason: 'deload' };
  }

  if (rule.progression === 'fixed' || !complete) {
    return { weightKg: weight, reps: p.repMin, reason: 'hold' };
  }

  const lowest = Math.min(...working.map((s) => s.reps));
  return { weightKg: weight, reps: Math.min(p.repMax, Math.max(p.repMin, lowest + 1)), reason: 'hold' };
}

/**
 * Cut warning: ≥ 2 exercises whose latest exposure has fewer total reps than the one before,
 * at the same or lower top weight.
 */
export function cutWarning(histories: Exposure[][]): boolean {
  let drops = 0;
  for (const h of histories) {
    if (h.length < 2) continue;
    const prev = h[h.length - 2] as Exposure;
    const last = h[h.length - 1] as Exposure;
    if (topWeight(last) <= topWeight(prev) && totalReps(last) < totalReps(prev)) drops++;
  }
  return drops >= 2;
}
