import { describe, expect, test } from 'vitest';
import { cutWarning, isStalled, nextTarget, roundTo, targetLabel } from './progression';
import type { Exposure, ExerciseRule, Prescription } from './types';

const ex = (date: string, weight: number, reps: number[], done = reps.map(() => true)): Exposure => ({
  date,
  sets: reps.map((r, i) => ({ weightKg: weight, reps: r, done: done[i] ?? true })),
});

const bench: ExerciseRule = { increment: 2.5, progression: 'fixed', kind: 'barbell' };
const bench4x5: Prescription = { sets: 4, repMin: 5, repMax: 5 };
const ohp: ExerciseRule = { increment: 1.25, progression: 'double', kind: 'barbell' };
const ohp3x8to10: Prescription = { sets: 3, repMin: 8, repMax: 10 };

describe('roundTo', () => {
  test('rounds to nearest increment', () => {
    expect(roundTo(72, 2.5)).toBe(72.5);
    expect(roundTo(45.1, 1.25)).toBe(45);
  });
});

describe('nextTarget', () => {
  test('no history → first', () => {
    expect(nextTarget([], bench4x5, bench, { cut: false })).toEqual({ weightKg: 0, reps: 5, reason: 'first' });
  });

  test('fixed: all sets hit → add increment', () => {
    const h = [ex('2026-12-01', 80, [5, 5, 5, 5])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 82.5, reps: 5, reason: 'increase' });
  });

  test('fixed: missed a rep → hold', () => {
    const h = [ex('2026-12-01', 80, [5, 5, 4, 5])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 80, reps: 5, reason: 'hold' });
  });

  test('double: all sets at top of range → add increment, reset to repMin', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase' });
  });

  test('double: not all at top → hold, aim lowest set +1', () => {
    const h = [ex('2026-12-01', 50, [10, 9, 8])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 50, reps: 9, reason: 'hold' });
  });

  test('incomplete sets → hold', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10], [true, true, false])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false }).reason).toBe('hold');
  });

  test('cut: would increase → cut-hold at same weight', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: true })).toEqual({ weightKg: 50, reps: 10, reason: 'cut-hold' });
  });

  test('stalled → deload 10 %, rounded to increment', () => {
    const h = [
      ex('2026-11-20', 80, [5, 5, 5, 4]),
      ex('2026-11-25', 80, [5, 5, 5, 4]),
      ex('2026-12-01', 80, [5, 5, 4, 4]),
    ];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 72.5, reps: 5, reason: 'deload' });
  });

  test('stalled on a cut → hold, no deload', () => {
    const h = [
      ex('2026-11-20', 80, [5, 5, 5, 4]),
      ex('2026-11-25', 80, [5, 5, 5, 4]),
      ex('2026-12-01', 80, [5, 5, 4, 4]),
    ];
    expect(nextTarget(h, bench4x5, bench, { cut: true }).reason).toBe('hold');
  });
});

describe('isStalled', () => {
  test('needs 3 exposures', () => {
    expect(isStalled([ex('a', 80, [5]), ex('b', 80, [5])])).toBe(false);
  });
  test('rep increase within window → not stalled', () => {
    expect(isStalled([ex('a', 80, [5, 5, 4, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 5, 4])])).toBe(false);
  });
  test('weight change within window → not stalled', () => {
    expect(isStalled([ex('a', 77.5, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 4, 4])])).toBe(false);
  });
  test('same weight, non-increasing reps → stalled', () => {
    expect(isStalled([ex('a', 80, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 4, 4])])).toBe(true);
  });
});

describe('cutWarning', () => {
  const dropped = [ex('a', 80, [5, 5, 5, 5]), ex('b', 80, [5, 5, 4, 4])];
  const fine = [ex('a', 80, [5, 5, 5, 5]), ex('b', 80, [5, 5, 5, 5])];
  test('two exercises dropped → true', () => {
    expect(cutWarning([dropped, dropped, fine])).toBe(true);
  });
  test('one exercise dropped → false', () => {
    expect(cutWarning([dropped, fine])).toBe(false);
  });
  test('rep drop at higher weight does not count', () => {
    const heavier = [ex('a', 80, [5, 5, 5, 5]), ex('b', 82.5, [5, 5, 4, 4])];
    expect(cutWarning([heavier, heavier])).toBe(false);
  });
});

// ---------- RIR ----------
/** Exposure with RIR per set (undefined entries = not logged). */
const rx = (date: string, weight: number, reps: number[], rir: (number | undefined)[]): Exposure => ({
  date,
  sets: reps.map((r, i) => {
    const s: Exposure['sets'][number] = { weightKg: weight, reps: r, done: true };
    const v = rir[i];
    if (v !== undefined) s.rir = v;
    return s;
  }),
});

describe('nextTarget with RIR', () => {
  test('no RIR data → identical to the classic rules', () => {
    const cases: [Exposure[], Prescription, ExerciseRule][] = [
      [[ex('a', 80, [5, 5, 5, 5])], bench4x5, bench],
      [[ex('a', 80, [5, 5, 4, 5])], bench4x5, bench],
      [[ex('a', 50, [10, 10, 10])], ohp3x8to10, ohp],
      [[ex('a', 50, [10, 9, 8])], ohp3x8to10, ohp],
      [[ex('a', 80, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 4, 4])], bench4x5, bench],
    ];
    for (const [h, p, r] of cases) {
      const withEmptyRir = h.map((e) => rx(e.date, e.sets[0]!.weightKg, e.sets.map((s) => s.reps), []));
      expect(nextTarget(withEmptyRir, p, r, { cut: false })).toEqual(nextTarget(h, p, r, { cut: false }));
      expect(nextTarget(h, p, r, { cut: false }).note).toBeUndefined();
    }
  });

  test('double: all at repMax with RIR ≥ 2 → +increment, no note', () => {
    const h = [rx('a', 50, [10, 10, 10], [2, 2, 2])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase' });
  });

  test('double: all at repMax, low RIR but no failure → still +increment', () => {
    const h = [rx('a', 50, [10, 10, 10], [1, 1, 1])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false }).reason).toBe('increase');
  });

  test('double: all at repMax but a set at RIR 0 → hold · grind', () => {
    const h = [rx('a', 50, [10, 10, 10], [2, 1, 0])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 50, reps: 10, reason: 'hold', note: 'grind' });
  });

  test('grind hold only once: second grinding session at the same weight → +increment', () => {
    const h = [rx('a', 50, [10, 10, 10], [1, 0, 0]), rx('b', 50, [10, 10, 10], [1, 1, 0])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase' });
  });

  test('grind after a normal hold at the same weight → hold · grind', () => {
    const h = [rx('a', 50, [10, 9, 8], [1, 0, 0]), rx('b', 50, [10, 10, 10], [1, 1, 0])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false }).note).toBe('grind');
  });

  test('double: every set ≥ repMin with RIR ≥ 3 → +increment although not all at repMax', () => {
    const h = [rx('a', 50, [9, 8, 8], [3, 3, 3])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase', note: 'easy' });
  });

  test('double: easy needs RIR on every set', () => {
    const h = [rx('a', 50, [9, 8, 8], [3, 3, undefined])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 50, reps: 9, reason: 'hold' });
  });

  test('double: easy needs every set ≥ repMin', () => {
    const h = [rx('a', 50, [9, 8, 7], [3, 3, 3])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false }).reason).toBe('hold');
  });

  test('double: all at repMax with RIR 3+ → normal +increment (easy note not needed)', () => {
    const h = [rx('a', 50, [10, 10, 10], [3, 3, 3])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase' });
  });

  test('fixed: all hit with RIR ≥ 1 → +increment', () => {
    const h = [rx('a', 80, [5, 5, 5, 5], [2, 2, 1, 1])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 82.5, reps: 5, reason: 'increase' });
  });

  test('fixed: all hit, only the last set at RIR 0 → still +increment', () => {
    const h = [rx('a', 80, [5, 5, 5, 5], [2, 1, 1, 0])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 82.5, reps: 5, reason: 'increase' });
  });

  test('fixed: all hit but an earlier set at RIR 0 → hold · grind', () => {
    const h = [rx('a', 80, [5, 5, 5, 5], [1, 0, 0, 0])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 80, reps: 5, reason: 'hold', note: 'grind' });
  });

  test('fixed: all hit with RIR 3+ on every set → +2× increment', () => {
    const h = [rx('a', 80, [5, 5, 5, 5], [3, 3, 3, 3])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 85, reps: 5, reason: 'increase', note: 'jump' });
  });

  test('fixed: missed rep → hold regardless of RIR', () => {
    const h = [rx('a', 80, [5, 5, 4, 5], [3, 3, 3, 3])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 80, reps: 5, reason: 'hold' });
  });

  test('cut: load held, too easy bumps the rep target', () => {
    const fixedEasy = [rx('a', 80, [5, 5, 5, 5], [3, 3, 3, 3])];
    expect(nextTarget(fixedEasy, bench4x5, bench, { cut: true })).toEqual({ weightKg: 80, reps: 6, reason: 'cut-hold', note: 'easy' });
    const doubleEasy = [rx('a', 50, [9, 8, 8], [3, 3, 3])];
    expect(nextTarget(doubleEasy, ohp3x8to10, ohp, { cut: true })).toEqual({ weightKg: 50, reps: 10, reason: 'hold', note: 'easy' });
  });

  test('cut: grinding is just a cut-hold', () => {
    const h = [rx('a', 50, [10, 10, 10], [0, 0, 0])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: true })).toEqual({ weightKg: 50, reps: 10, reason: 'cut-hold' });
  });

  test('two failed sessions at the same weight (RIR 0 misses) → deload', () => {
    const h = [rx('a', 80, [5, 5, 4, 4], [1, 1, 0, 0]), rx('b', 80, [5, 5, 4, 3], [1, 0, 0, 0])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 72.5, reps: 5, reason: 'deload' });
  });

  test('classic stall but reps left in the tank → hold, not deload', () => {
    const h = [
      ex('a', 80, [5, 5, 5, 4]),
      ex('b', 80, [5, 5, 5, 4]),
      rx('c', 80, [5, 5, 4, 4], [2, 2, 2, 2]),
    ];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 80, reps: 5, reason: 'hold' });
  });
});

describe('isStalled with RIR', () => {
  test('RIR-0 misses in 2 sessions with no rep gain → stalled (with goal)', () => {
    const h = [rx('a', 80, [5, 5, 4, 4], [1, 1, 0, 0]), rx('b', 80, [5, 5, 4, 4], [1, 1, 0, 0])];
    expect(isStalled(h, 5)).toBe(true);
    expect(isStalled(h)).toBe(false); // no goal → classic rule only
  });
  test('misses not at failure → not an early stall', () => {
    const h = [rx('a', 80, [5, 5, 4, 4], [1, 1, 1, 1]), rx('b', 80, [5, 5, 4, 4], [1, 1, 1, 1])];
    expect(isStalled(h, 5)).toBe(false);
  });
  test('rep gain between failed sessions → not stalled', () => {
    const h = [rx('a', 80, [5, 5, 4, 3], [1, 1, 0, 0]), rx('b', 80, [5, 5, 4, 4], [1, 1, 0, 0])];
    expect(isStalled(h, 5)).toBe(false);
  });
  test('classic stall with partial RIR → still stalled', () => {
    const h = [ex('a', 80, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), rx('c', 80, [5, 5, 4, 4], [2, 2, 2, undefined])];
    expect(isStalled(h)).toBe(true);
  });
});

describe('targetLabel', () => {
  test('labels', () => {
    expect(targetLabel({ weightKg: 82.5, reps: 5, reason: 'increase' }, 2.5, 'kg')).toBe('+2.5 kg');
    expect(targetLabel({ weightKg: 85, reps: 5, reason: 'increase', note: 'jump' }, 2.5, 'kg')).toBe('+5 kg · easy');
    expect(targetLabel({ weightKg: 51.25, reps: 8, reason: 'increase', note: 'easy' }, 1.25, 'kg')).toBe('+1.25 kg · easy');
    expect(targetLabel({ weightKg: 50, reps: 10, reason: 'hold', note: 'grind' }, 1.25, 'kg')).toBe('Hold · grind');
    expect(targetLabel({ weightKg: 50, reps: 10, reason: 'hold' }, 1.25, 'kg')).toBe('Hold');
    expect(targetLabel({ weightKg: 72.5, reps: 5, reason: 'deload' }, 2.5, 'kg')).toBe('Deload −10%');
    expect(targetLabel({ weightKg: 80, reps: 5, reason: 'cut-hold' }, 2.5, 'kg')).toBe('Cut: hold');
    expect(targetLabel({ weightKg: 80, reps: 6, reason: 'cut-hold', note: 'easy' }, 2.5, 'kg')).toBe('Cut: hold · +1 rep');
    expect(targetLabel({ weightKg: 0, reps: 5, reason: 'first' }, 2.5, 'kg')).toBe('First time');
    expect(targetLabel({ weightKg: 0, reps: 5, reason: 'increase', note: 'jump' }, 5, 'lb')).toBe('+10 lb · easy');
  });
});
