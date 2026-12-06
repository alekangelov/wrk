import { expect, test } from 'vitest';
import { bestE1rm, e1rm } from './e1rm';

test('e1rm uses Epley, rounded to 0.1', () => {
  expect(e1rm(100, 5)).toBe(116.7);
  expect(e1rm(100, 1)).toBe(100);
  expect(e1rm(100, 0)).toBe(0);
});

test('bestE1rm takes best done set', () => {
  const ex = {
    date: '2026-12-01',
    sets: [
      { weightKg: 80, reps: 5, done: true },
      { weightKg: 85, reps: 3, done: true },
      { weightKg: 90, reps: 5, done: false },
    ],
  };
  expect(bestE1rm(ex, 'barbell')).toBe(93.5);
});

test('bestE1rm adds bodyweight for loaded bodyweight lifts', () => {
  const ex = { date: '2026-12-01', bodyweightKg: 80, sets: [{ weightKg: 12.5, reps: 6, done: true }] };
  expect(bestE1rm(ex, 'bodyweight-loaded')).toBe(111);
});

test('bestE1rm is 0 with no done sets', () => {
  expect(bestE1rm({ date: '2026-12-01', sets: [] }, 'barbell')).toBe(0);
});
