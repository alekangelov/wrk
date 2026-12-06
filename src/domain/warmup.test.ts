import { describe, expect, test } from 'vitest';
import { warmupSets } from './warmup';

describe('warmupSets: barbell', () => {
  test('kg ramp', () => {
    expect(warmupSets(100, 'barbell', 'kg', 2.5)).toEqual([
      { weight: 20, reps: 10 },
      { weight: 40, reps: 5 },
      { weight: 60, reps: 3 },
      { weight: 80, reps: 2 },
    ]);
  });

  test('rounds to loadable plate pairs', () => {
    expect(warmupSets(72.5, 'barbell', 'kg', 2.5)).toEqual([
      { weight: 20, reps: 10 },
      { weight: 30, reps: 5 },
      { weight: 42.5, reps: 3 },
      { weight: 57.5, reps: 2 },
    ]);
  });

  test('lb ramp uses 45 lb bar and 5 lb steps', () => {
    expect(warmupSets(225, 'barbell', 'lb', 5)).toEqual([
      { weight: 45, reps: 10 },
      { weight: 90, reps: 5 },
      { weight: 135, reps: 3 },
      { weight: 180, reps: 2 },
    ]);
  });

  test('skips steps at or below the bar and duplicates', () => {
    expect(warmupSets(30, 'barbell', 'kg', 2.5)).toEqual([
      { weight: 20, reps: 10 },
      { weight: 25, reps: 2 },
    ]);
  });

  test('none at or below the bar', () => {
    expect(warmupSets(20, 'barbell', 'kg', 2.5)).toEqual([]);
    expect(warmupSets(0, 'barbell', 'kg', 2.5)).toEqual([]);
  });
});

describe('warmupSets: other kinds', () => {
  test('dumbbell: 50%×8, 75%×4 rounded to increment', () => {
    expect(warmupSets(30, 'dumbbell', 'kg', 2)).toEqual([
      { weight: 16, reps: 8 },
      { weight: 22, reps: 4 },
    ]);
  });

  test('cable and machine', () => {
    expect(warmupSets(50, 'cable', 'kg', 2.5)).toEqual([
      { weight: 25, reps: 8 },
      { weight: 37.5, reps: 4 },
    ]);
    expect(warmupSets(100, 'machine', 'lb', 10)).toEqual([
      { weight: 50, reps: 8 },
      { weight: 80, reps: 4 },
    ]);
  });

  test('light weights collapse to one or zero sets', () => {
    expect(warmupSets(4, 'dumbbell', 'kg', 2)).toEqual([{ weight: 2, reps: 8 }]);
    expect(warmupSets(2, 'dumbbell', 'kg', 2)).toEqual([]);
  });

  test('bodyweight kinds get none', () => {
    expect(warmupSets(20, 'bodyweight-loaded', 'kg', 1.25)).toEqual([]);
    expect(warmupSets(0, 'bodyweight', 'kg', 0)).toEqual([]);
  });
});
