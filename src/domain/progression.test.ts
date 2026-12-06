import { describe, expect, test } from 'vitest';
import { cutWarning, isStalled, nextTarget, roundTo } from './progression';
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
