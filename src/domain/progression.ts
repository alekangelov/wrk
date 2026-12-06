import type { Exposure, ExerciseRule, LoggedSet, Prescription } from './types';

export type TargetReason = 'first' | 'increase' | 'hold' | 'deload' | 'cut-hold';

/**
 * Extra context from reps-in-reserve (RIR). Only ever set when RIR was logged, so histories
 * without RIR produce exactly the same targets as before.
 * - 'jump'  — increase by 2× increment (fixed reps, every set ≥ 3 RIR)
 * - 'easy'  — increase although not every set reached the top of the range (double, every set ≥ 3 RIR);
 *             on a cut (reason 'cut-hold' / 'hold') it means the rep target was bumped instead of the load
 * - 'grind' — hold one more session because the target was hit at failure
 */
export type TargetNote = 'easy' | 'jump' | 'grind';

export interface Target {
  weightKg: number;
  reps: number;
  reason: TargetReason;
  note?: TargetNote;
}

/** RIR values; 3 means "3 or more". */
export const RIR_VALUES = [3, 2, 1, 0] as const;
export const rirText = (rir: number) => (rir >= 3 ? '3+' : String(rir));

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

const hasRir = (s: LoggedSet): s is LoggedSet & { rir: number } => typeof s.rir === 'number';
/** Every set has RIR recorded and it is ≥ min. False when any RIR is missing. */
const allRirAtLeast = (sets: LoggedSet[], min: number) => sets.length > 0 && sets.every((s) => hasRir(s) && s.rir >= min);
/** A done set that missed the rep goal at failure (RIR 0). */
const failedAt = (sets: LoggedSet[], goal: number) => sets.some((s) => s.reps < goal && s.rir === 0);

/**
 * Stall detection.
 * - Classic: last 3 exposures at the same top weight with non-increasing total reps — unless the
 *   latest exposure has RIR on every set and all are ≥ 2 (reps were left in the tank: not a true stall).
 * - With RIR (only when `goal` is given): the last 2 exposures at the same weight both missed reps
 *   on a set taken to failure (RIR 0), with no rep gain → stalled one session earlier.
 * Without RIR data this is exactly the classic rule.
 */
export function isStalled(history: Exposure[], goal?: number): boolean {
  if (goal !== undefined && history.length >= 2) {
    const [b, c] = history.slice(-2) as [Exposure, Exposure];
    if (
      topWeight(b) === topWeight(c) &&
      failedAt(doneSets(b), goal) &&
      failedAt(doneSets(c), goal) &&
      totalReps(c) <= totalReps(b)
    ) return true;
  }
  if (history.length < 3) return false;
  const [a, b, c] = history.slice(-3) as [Exposure, Exposure, Exposure];
  const sameWeight = topWeight(a) === topWeight(b) && topWeight(b) === topWeight(c);
  const noRepGain = totalReps(b) <= totalReps(a) && totalReps(c) <= totalReps(b);
  if (!(sameWeight && noRepGain)) return false;
  return !allRirAtLeast(doneSets(c), 2);
}

/**
 * Was the target hit by grinding? Double progression: any set at RIR 0.
 * Fixed reps: a set before the last at RIR 0 (a hard last set is normal for linear progression).
 */
function grinded(sets: LoggedSet[], rule: ExerciseRule): boolean {
  const pool = rule.progression === 'fixed' ? sets.slice(0, -1) : sets;
  return pool.some((s) => s.rir === 0);
}

function hitAll(e: Exposure, p: Prescription, goal: number): boolean {
  const working = doneSets(e);
  return working.length >= p.sets && working.every((s) => s.reps >= goal);
}

/**
 * Next session's target.
 *
 * RIR rules (all inactive when RIR wasn't logged — then this is the classic double/fixed progression):
 * - All sets hit the goal, but grinded (see `grinded`) → hold the weight one more session
 *   (note 'grind'), unless the previous session was already such a hold at this weight.
 * - Fixed reps, all sets hit with RIR ≥ 3 on every set → +2× increment (note 'jump').
 * - Double progression, every set ≥ repMin with RIR ≥ 3 on every set → +increment even if not
 *   every set reached repMax (note 'easy').
 * - Stalls: see `isStalled` (RIR 0 misses count as true stalls; clear reserve is not a stall).
 * - Cut: load is held as before; if every set had RIR ≥ 3 the rep target goes up instead (note 'easy').
 */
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
  const easy = allRirAtLeast(working, 3);

  if (allHit) {
    if (opts.cut) {
      if (easy) return { weightKg: weight, reps: goal + 1, reason: 'cut-hold', note: 'easy' };
      return { weightKg: weight, reps: goal, reason: 'cut-hold' };
    }
    if (grinded(working, rule)) {
      const prev = history.at(-2);
      const alreadyHeld = prev !== undefined && topWeight(prev) === weight && hitAll(prev, p, goal) && grinded(doneSets(prev), rule);
      if (!alreadyHeld) return { weightKg: weight, reps: goal, reason: 'hold', note: 'grind' };
    }
    if (easy && rule.progression === 'fixed') {
      return { weightKg: roundTo(weight + 2 * rule.increment, rule.increment), reps: p.repMin, reason: 'increase', note: 'jump' };
    }
    return { weightKg: roundTo(weight + rule.increment, rule.increment), reps: p.repMin, reason: 'increase' };
  }

  const lowest = working.length ? Math.min(...working.map((s) => s.reps)) : 0;

  if (rule.progression === 'double' && complete && easy && working.every((s) => s.reps >= p.repMin)) {
    if (opts.cut) return { weightKg: weight, reps: Math.min(p.repMax, lowest + 2), reason: 'hold', note: 'easy' };
    return { weightKg: roundTo(weight + rule.increment, rule.increment), reps: p.repMin, reason: 'increase', note: 'easy' };
  }

  if (!opts.cut && isStalled(history, goal)) {
    return { weightKg: roundTo(weight * 0.9, rule.increment), reps: p.repMin, reason: 'deload' };
  }

  if (rule.progression === 'fixed' || !complete) {
    return { weightKg: weight, reps: p.repMin, reason: 'hold' };
  }

  return { weightKg: weight, reps: Math.min(p.repMax, Math.max(p.repMin, lowest + 1)), reason: 'hold' };
}

/** Short text for the target chip, e.g. "+2.5 kg", "+5 kg · easy", "Hold · grind", "Deload −10%". */
export function targetLabel(t: Target, increment: number, unit: string): string {
  switch (t.reason) {
    case 'first': return 'First time';
    case 'deload': return 'Deload −10%';
    case 'increase': {
      const step = Number((increment * (t.note === 'jump' ? 2 : 1)).toFixed(2));
      return `+${step} ${unit}${t.note === 'jump' || t.note === 'easy' ? ' · easy' : ''}`;
    }
    case 'cut-hold': return t.note === 'easy' ? 'Cut: hold · +1 rep' : 'Cut: hold';
    default:
      if (t.note === 'grind') return 'Hold · grind';
      if (t.note === 'easy') return 'Hold · more reps';
      return 'Hold';
  }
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
