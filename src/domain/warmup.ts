import { BAR, PLATES } from './plates';
import { roundTo } from './progression';
import type { ExerciseKind } from './types';
import type { Unit } from './units';

export interface WarmupSet {
  weight: number;
  reps: number;
}

const BARBELL_RAMP: [pct: number, reps: number][] = [[0.4, 5], [0.6, 3], [0.8, 2]];
const LIGHT_RAMP: [pct: number, reps: number][] = [[0.5, 8], [0.75, 4]];

/**
 * Warm-up sets leading up to `working` (in `unit`).
 * - barbell: bar×10, then ~40%×5, ~60%×3, ~80%×2, rounded to loadable plate pairs.
 * - dumbbell / cable / machine: ~50%×8, ~75%×4, rounded to the exercise increment.
 * - bodyweight kinds: none.
 * Steps that round to ≤ the previous step (or the bar), or ≥ the working weight, are skipped.
 */
export function warmupSets(working: number, kind: ExerciseKind, unit: Unit, increment: number): WarmupSet[] {
  if (!(working > 0)) return [];
  const out: WarmupSet[] = [];
  const push = (weight: number, reps: number, floor: number) => {
    const prev = out.at(-1)?.weight ?? floor;
    if (weight > prev && weight < working) out.push({ weight, reps });
  };

  if (kind === 'barbell') {
    const bar = BAR[unit];
    if (working <= bar) return [];
    const step = 2 * Math.min(...PLATES[unit]); // smallest loadable jump: one small plate per side
    out.push({ weight: bar, reps: 10 });
    for (const [pct, reps] of BARBELL_RAMP) push(bar + roundTo(working * pct - bar, step), reps, bar);
    return out;
  }

  if (kind === 'dumbbell' || kind === 'cable' || kind === 'machine') {
    const step = increment > 0 ? increment : unit === 'lb' ? 5 : 2.5;
    for (const [pct, reps] of LIGHT_RAMP) push(roundTo(working * pct, step), reps, 0);
    return out;
  }

  return [];
}
