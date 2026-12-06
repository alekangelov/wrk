import type { Muscle } from './types';

export interface SetStamp {
  exerciseId: string;
  done: boolean;
  at: number; // epoch ms
}

const WEEK_MS = 7 * 86_400_000;

export function setsPerMuscle(
  sets: SetStamp[],
  musclesByExercise: Record<string, Muscle[]>,
  now: Date,
): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  const from = now.getTime() - WEEK_MS;
  for (const s of sets) {
    if (!s.done || s.at < from || s.at > now.getTime()) continue;
    for (const m of musclesByExercise[s.exerciseId] ?? []) out[m] = (out[m] ?? 0) + 1;
  }
  return out;
}
