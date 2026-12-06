import { describe, expect, test } from 'vitest';
import {
  calorieTarget, cutGuardrail, dayCalorieAdjust, estimateTdee, fallbackTdee, macros, weeklyRatePct, weightTrend,
} from './nutrition';
import type { DayEntry } from './types';

const days = (n: number, f: (i: number) => DayEntry): DayEntry[] => Array.from({ length: n }, (_, i) => f(i));
const date = (i: number) => {
  const d = new Date(2026, 10, 1 + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('weightTrend', () => {
  test('EMA over weigh-ins, skipping missing days', () => {
    const t = weightTrend(
      [{ date: '2026-11-01', weightKg: 80 }, { date: '2026-11-02' }, { date: '2026-11-03', weightKg: 81 }, { date: '2026-11-04', weightKg: 79 }],
      0.5,
    );
    expect(t).toEqual([
      { date: '2026-11-01', trend: 80 },
      { date: '2026-11-03', trend: 80.5 },
      { date: '2026-11-04', trend: 79.75 },
    ]);
  });

  test('sorts input by date', () => {
    const t = weightTrend([{ date: '2026-11-02', weightKg: 82 }, { date: '2026-11-01', weightKg: 80 }], 0.5);
    expect(t[0]).toEqual({ date: '2026-11-01', trend: 80 });
  });
});

describe('estimateTdee', () => {
  test('stable weight → TDEE equals average intake', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80, kcal: 2500 }));
    expect(estimateTdee(d)?.tdee).toBe(2500);
  });

  test('losing 1 kg over 20 days at 2000 kcal → 2385', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80 - i / 20, kcal: 2000 }));
    expect(estimateTdee(d, { alpha: 1 })?.tdee).toBe(2385);
  });

  test('fewer than 14 intake days → null', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80, kcal: i < 13 ? 2500 : undefined }));
    expect(estimateTdee(d)).toBeNull();
  });

  test('only uses the last 21 days', () => {
    const old = days(30, (i) => ({ date: date(i), weightKg: 80, kcal: i < 9 ? 5000 : 2500 }));
    expect(estimateTdee(old)?.tdee).toBe(2500);
  });
});

test('fallbackTdee is 33 kcal per kg', () => {
  expect(fallbackTdee(80)).toBe(2640);
});

test('calorieTarget by phase', () => {
  expect(calorieTarget(2900, 'cut')).toBe(2500);
  expect(calorieTarget(2900, 'maintain')).toBe(2900);
  expect(calorieTarget(2900, 'bulk')).toBe(3150);
});

test('macros: protein and fat per kg, carbs fill the rest', () => {
  expect(macros(2500, 80, 2.0, 0.7)).toEqual({ proteinG: 160, fatG: 56, carbG: 339 });
});

test('dayCalorieAdjust shifts carbs by day type', () => {
  expect(dayCalorieAdjust('key')).toBe(250);
  expect(dayCalorieAdjust('long')).toBe(250);
  expect(dayCalorieAdjust('normal')).toBe(0);
  expect(dayCalorieAdjust('off')).toBe(-250);
});

test('weeklyRatePct over the trend window', () => {
  const r = weeklyRatePct([{ date: '2026-11-22', trend: 82 }, { date: '2026-12-06', trend: 81.18 }]);
  expect(r).toBeCloseTo(-0.5, 2);
  expect(weeklyRatePct([{ date: '2026-11-22', trend: 82 }])).toBeNull();
});

test('cutGuardrail', () => {
  expect(cutGuardrail(-1.2, false)).toBe(true);
  expect(cutGuardrail(-0.6, true)).toBe(true);
  expect(cutGuardrail(-0.6, false)).toBe(false);
});
