import { expect, test } from 'vitest';
import { setsPerMuscle } from './volume';
import type { Muscle } from './types';

const muscles: Record<string, Muscle[]> = { bench: ['chest', 'triceps'], row: ['back'] };
const now = new Date(2026, 11, 6, 12);

test('counts done sets per muscle in the last 7 days', () => {
  const sets = [
    { exerciseId: 'bench', done: true, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'bench', done: true, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'bench', done: false, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'row', done: true, at: new Date(2026, 10, 28).getTime() }, // 8+ days ago
    { exerciseId: 'row', done: true, at: new Date(2026, 11, 1).getTime() },
  ];
  expect(setsPerMuscle(sets, muscles, now)).toEqual({ chest: 2, triceps: 2, back: 1 });
});

test('unknown exercise is ignored', () => {
  expect(setsPerMuscle([{ exerciseId: 'x', done: true, at: now.getTime() }], muscles, now)).toEqual({});
});
