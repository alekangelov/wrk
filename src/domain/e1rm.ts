import type { ExerciseKind, Exposure } from './types';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function e1rm(weightKg: number, reps: number): number {
  if (reps <= 0) return 0;
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

export function bestE1rm(ex: Exposure, kind: ExerciseKind): number {
  const extra = kind === 'bodyweight-loaded' ? ex.bodyweightKg ?? 0 : 0;
  let best = 0;
  for (const s of ex.sets) {
    if (!s.done) continue;
    best = Math.max(best, e1rm(s.weightKg + extra, s.reps));
  }
  return best;
}
