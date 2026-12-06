import { describe, expect, test } from 'vitest';
import { joinNames, reviewWeekOf, weeklyReview, type ReviewInput, type ReviewLift } from './review';
import type { Exposure } from './types';
import { toISODate } from './week';

// Week under review: Mon 2026-11-30 … Sun 2026-12-06. Previous: 2026-11-23 … 2026-11-29.
const SUNDAY = new Date(2026, 11, 6, 18);
const MONDAY_AFTER = new Date(2026, 11, 7, 8);
const WEDNESDAY = new Date(2026, 11, 2, 12);

const ex = (date: string, weight: number, reps: number[]): Exposure => ({
  date,
  sets: reps.map((r) => ({ weightKg: weight, reps: r, done: true })),
});

const week = (from: string, n = 7) =>
  Array.from({ length: n }, (_, i) => {
    const [y, m, d] = from.split('-').map(Number);
    return toISODate(new Date(y!, m! - 1, d! + i));
  });

const base = (over: Partial<ReviewInput> = {}): ReviewInput => ({
  now: SUNDAY,
  weekOf: SUNDAY,
  liftDates: ['2026-11-30', '2026-12-02', '2026-12-04', '2026-11-24'],
  rides: [
    { date: '2026-12-01', type: 'z2', minutes: 90 },
    { date: '2026-12-03', type: 'tempo', minutes: 70 },
    { date: '2026-12-05', type: 'z2', minutes: 120 },
    { date: '2026-11-25', type: 'z2', minutes: 60 },
  ],
  days: week('2026-11-30').map((date) => ({ date, kcal: 2500, proteinG: 170 })),
  trend: [
    { date: '2026-11-29', trend: 82 },
    { date: '2026-12-06', trend: 81.6 },
  ],
  lifts: [],
  targets: { z2MinutesPerWeek: 240, keyRidesPerWeek: 1, kcal: 2500, proteinG: 160 },
  ...over,
});

describe('weekStats via weeklyReview', () => {
  test('counts this week and last week separately', () => {
    const r = weeklyReview(base());
    expect(r.week).toMatchObject({ start: '2026-11-30', end: '2026-12-06', elapsed: 7, lifts: 3, z2Minutes: 210, keyRides: 1, avgKcal: 2500, proteinHit: 7 });
    expect(r.week.weightChange).toBeCloseTo(-0.4, 5);
    expect(r.prev).toMatchObject({ start: '2026-11-23', lifts: 1, z2Minutes: 60, keyRides: 0, kcalDays: 0 });
    expect(r.final).toBe(false);
  });
  test('midweek only counts elapsed days, pace-based Z2', () => {
    const r = weeklyReview(base({ now: WEDNESDAY, weekOf: WEDNESDAY }));
    expect(r.week.elapsed).toBe(3);
    expect(r.week.z2Minutes).toBe(90);
    expect(r.z2Behind).toBe(Math.round((240 * 3) / 7 - 90));
  });
  test('no protein target → proteinHit undefined', () => {
    expect(weeklyReview(base({ targets: { z2MinutesPerWeek: 240, keyRidesPerWeek: 1 } })).week.proteinHit).toBeUndefined();
  });
});

test('reviewWeekOf: Monday reviews last week', () => {
  expect(toISODate(reviewWeekOf(MONDAY_AFTER))).toBe('2026-11-30');
  expect(toISODate(reviewWeekOf(SUNDAY))).toBe('2026-12-06');
  const r = weeklyReview(base({ now: MONDAY_AFTER, weekOf: reviewWeekOf(MONDAY_AFTER) }));
  expect(r.final).toBe(true);
  expect(r.week.start).toBe('2026-11-30');
});

describe('progressed and stalled', () => {
  const bench: ReviewLift = { name: 'Bench', kind: 'barbell', history: [ex('2026-11-24', 80, [5, 5, 5, 5]), ex('2026-12-02', 82.5, [5, 5, 5, 5])] };
  const stall = (name: string): ReviewLift => ({
    name,
    kind: 'barbell',
    history: [ex('2026-11-20', 50, [8, 8, 8]), ex('2026-11-26', 50, [8, 8, 8]), ex('2026-12-03', 50, [8, 8, 7])],
  });
  test('e1RM up vs the last exposure before the week', () => {
    expect(weeklyReview(base({ lifts: [bench] })).progressed).toEqual(['Bench']);
  });
  test('stalled lifts are listed; old stalls are ignored', () => {
    const old: ReviewLift = { ...stall('Curl'), history: stall('Curl').history.map((x, i) => ({ ...x, date: `2026-10-0${i + 1}` })) };
    expect(weeklyReview(base({ lifts: [stall('OHP'), old] })).stalled).toEqual(['OHP']);
  });
  test('≥ 2 stalls → deload suggestion first', () => {
    const r = weeklyReview(base({ lifts: [stall('OHP'), stall('Row')], rides: [] }));
    expect(r.suggestion).toBe('OHP and Row stalled — take a deload week (−10%)');
    expect(r.tone).toBe('warn');
  });
});

describe('suggestion', () => {
  test('Z2 behind on Sunday → long ride today', () => {
    const r = weeklyReview(base({ targets: { z2MinutesPerWeek: 300, keyRidesPerWeek: 1, kcal: 2500, proteinG: 160 } }));
    expect(r.suggestion).toBe('Z2 is 90 min behind — add a long ride today');
  });
  test('Z2 short on a finished week', () => {
    const r = weeklyReview(base({ now: MONDAY_AFTER, weekOf: reviewWeekOf(MONDAY_AFTER), targets: { z2MinutesPerWeek: 300, keyRidesPerWeek: 1 } }));
    expect(r.suggestion).toBe('Z2 came up 90 min short — open the week with a long ride');
  });
  test('missing key ride late in the week', () => {
    const rides = base().rides.filter((x) => x.type !== 'tempo');
    expect(weeklyReview(base({ rides })).suggestion).toBe('Key ride still to do — get it in today');
  });
  test('protein days', () => {
    const days = week('2026-11-30').map((date, i) => ({ date, kcal: 2500, proteinG: i < 2 ? 170 : 120 }));
    expect(weeklyReview(base({ days })).suggestion).toBe('Protein hit 2/7 days — anchor every meal with it');
  });
  test('calories over target', () => {
    const days = week('2026-11-30').map((date) => ({ date, kcal: 2900, proteinG: 170 }));
    expect(weeklyReview(base({ days })).suggestion).toBe('Calories ran 400 over target — tighten up the evenings');
  });
  test('quiet week', () => {
    const r = weeklyReview(base({ liftDates: [], rides: [] }));
    expect(r.suggestion).toBe('Nothing logged yet — get the first session in today');
  });
  test('all good → names progressed lifts or a plain great week', () => {
    expect(weeklyReview(base()).suggestion).toBe('Great week — keep it rolling');
    const bench: ReviewLift = { name: 'Bench', kind: 'barbell', history: [ex('2026-11-24', 80, [5]), ex('2026-12-02', 85, [5])] };
    const r = weeklyReview(base({ lifts: [bench] }));
    expect(r.suggestion).toBe('Bench up — keep it rolling');
    expect(r.tone).toBe('good');
  });
});

test('joinNames', () => {
  expect(joinNames([])).toBe('');
  expect(joinNames(['OHP'])).toBe('OHP');
  expect(joinNames(['OHP', 'Row', 'Bench'])).toBe('OHP, Row and Bench');
  expect(joinNames(['A', 'B', 'C', 'D'])).toBe('A, B and 2 more');
});

test('large Z2 deficits read in hours', () => {
  const r = weeklyReview(base({ rides: [{ date: '2026-12-03', type: 'tempo', minutes: 60 }], targets: { z2MinutesPerWeek: 300, keyRidesPerWeek: 1 } }));
  expect(r.suggestion).toBe('Z2 is 5 h behind — add a long ride today');
});
