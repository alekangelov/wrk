import { e1rm } from './e1rm';
import type { Exposure, LoggedSet } from './types';

/**
 * Personal records.
 *
 * Weights are compared as logged, all in one unit. For loaded bodyweight lifts (dips, pull-ups)
 * that is the *added* weight only: bodyweight drifts between sessions and isn't always logged,
 * so including it would make PRs depend on the scale rather than the bar. Unloaded reps still
 * count as rep PRs (weight 0).
 */
export interface PrFlags {
  /** New best estimated 1RM (Epley). */
  e1rm: boolean;
  /** More reps than ever at this weight or heavier. */
  reps: boolean;
}

export const isPr = (f: PrFlags | null | undefined): f is PrFlags => !!f && (f.e1rm || f.reps);

type SetLike = Pick<LoggedSet, 'weightKg' | 'reps'>;

/**
 * Is `set` a PR against `prior` (done sets only are considered)?
 * No prior sets → no PR: the first time doing an exercise isn't a record worth celebrating.
 */
export function checkPr(prior: LoggedSet[], set: SetLike): PrFlags {
  const done = prior.filter((s) => s.done && s.reps > 0);
  const none = { e1rm: false, reps: false };
  if (done.length === 0 || set.reps <= 0) return none;
  const best = done.reduce((m, s) => Math.max(m, e1rm(s.weightKg, s.reps)), 0);
  const repsAtOrAbove = done.filter((s) => s.weightKg >= set.weightKg).reduce((m, s) => Math.max(m, s.reps), 0);
  return {
    e1rm: set.weightKg > 0 && e1rm(set.weightKg, set.reps) > best,
    reps: set.reps > repsAtOrAbove,
  };
}

/**
 * PR flags for each set of one exercise in the current session, in order.
 * Undone sets get null; so does everything on the first-ever exposure. Earlier done sets in the session count as prior, so repeating
 * a PR on the next set doesn't flag again.
 */
export function sessionPrs(history: Exposure[], sets: LoggedSet[]): (PrFlags | null)[] {
  const prior: LoggedSet[] = history.flatMap((e) => e.sets);
  const first = !prior.some((s) => s.done && s.reps > 0);
  return sets.map((s) => {
    if (!s.done || first) return null;
    const flags = checkPr(prior, s);
    prior.push(s);
    return isPr(flags) ? flags : null;
  });
}
