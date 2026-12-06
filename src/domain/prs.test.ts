import { describe, expect, test } from 'vitest';
import { checkPr, isPr, sessionPrs } from './prs';
import type { Exposure } from './types';

const s = (weightKg: number, reps: number, done = true) => ({ weightKg, reps, done });
const ex = (...sets: ReturnType<typeof s>[]): Exposure => ({ date: '2026-12-01', sets });

describe('checkPr', () => {
  const prior = [s(100, 5), s(100, 5), s(90, 8)];

  test('no history → no PR', () => {
    expect(checkPr([], s(100, 5))).toEqual({ e1rm: false, reps: false });
  });

  test('heavier for the same reps is an e1RM PR', () => {
    expect(checkPr(prior, s(102.5, 5))).toEqual({ e1rm: true, reps: true });
  });

  test('more reps at the same weight is a rep PR (and e1RM)', () => {
    expect(checkPr(prior, s(100, 6))).toEqual({ e1rm: true, reps: true });
  });

  test('rep PR without e1RM PR', () => {
    // 80×9: e1RM 104 < 116.7, but nobody did 9+ reps at ≥ 80.
    expect(checkPr(prior, s(80, 9))).toEqual({ e1rm: false, reps: true });
  });

  test('matching a previous best is not a PR', () => {
    expect(isPr(checkPr(prior, s(100, 5)))).toBe(false);
    expect(isPr(checkPr(prior, s(90, 8)))).toBe(false);
    expect(isPr(checkPr(prior, s(80, 8)))).toBe(false);
  });

  test('ignores undone prior sets', () => {
    expect(checkPr([s(100, 5), s(120, 5, false)], s(110, 5)).e1rm).toBe(true);
  });

  test('bodyweight (0 added) can only rep-PR', () => {
    expect(checkPr([s(0, 10)], s(0, 12))).toEqual({ e1rm: false, reps: true });
    expect(isPr(checkPr([s(0, 10)], s(0, 10)))).toBe(false);
  });

  test('zero reps is never a PR', () => {
    expect(isPr(checkPr(prior, s(200, 0)))).toBe(false);
  });
});

describe('sessionPrs', () => {
  test('flags only the first set that beats history', () => {
    const r = sessionPrs([ex(s(100, 5), s(100, 5))], [s(100, 6), s(100, 6), s(100, 5), s(100, 7, false)]);
    expect(r.map(isPr)).toEqual([true, false, false, false]);
  });

  test('a later set can beat an earlier PR set', () => {
    const r = sessionPrs([ex(s(100, 5))], [s(100, 6), s(105, 6)]);
    expect(r.map(isPr)).toEqual([true, true]);
  });

  test('no history → nothing flagged', () => {
    expect(sessionPrs([], [s(100, 5), s(105, 5)]).map(isPr)).toEqual([false, false]);
  });
});
