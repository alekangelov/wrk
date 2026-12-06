import { describe, expect, test } from 'vitest';
import { weightTrend } from './nutrition';
import { indexScoreInput, plannedLifts, scoreHistory, scoreLabel, scoreWeek, weekScore, weekStreak, type ScoreInput } from './score';
import type { DayEntry, RideLog } from './types';
import { parseISODate } from './week';

// Week under test: Mon 2026-11-30 … Sun 2026-12-06.
const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const targets = { liftsPerWeek: 5, z2MinutesPerWeek: 360, keyRidesPerWeek: 1, proteinGPerKg: 2 };

function input(p: Partial<ScoreInput> & { now: Date }): ScoreInput {
  const days = p.days ?? [];
  return { liftDates: [], rides: [], days, trend: p.trend ?? weightTrend(days), targets, ...p };
}

/** 80 kg every day → protein target 160 g, 90% = 144 g. */
const day = (date: string, proteinG?: number, weigh = true): DayEntry => ({ date, ...(weigh ? { weightKg: 80 } : {}), ...(proteinG !== undefined ? { proteinG } : {}) });
const after = parseISODate('2026-12-08'); // the week is over

describe('scoreWeek', () => {
  test('everything done → 100, Elite week', () => {
    const s = weekScore(input({
      now: after,
      liftDates: WEEK.slice(0, 5),
      rides: [{ date: WEEK[5]!, type: 'z2', minutes: 360 }, { date: WEEK[2]!, type: 'vo2', minutes: 60 }],
      days: WEEK.map((d) => day(d, 150)),
    }), parseISODate(WEEK[0]!));
    expect(s.final).toBe(true);
    expect(s.score).toBe(100);
    expect(s.label).toBe('Elite week');
    expect(s.components.every((c) => c.status === 'done')).toBe(true);
    expect(s.left).toEqual([]);
  });

  test('partial week: weighted sum of each component', () => {
    const s = weekScore(input({
      now: after,
      liftDates: WEEK.slice(0, 3),
      rides: [{ date: WEEK[1]!, type: 'z2', minutes: 180 }, { date: WEEK[1]!, type: 'easy', minutes: 60 }],
      // 3 protein hits (≥144), one miss (143), 4 weigh-ins
      days: [day(WEEK[0]!, 144), day(WEEK[1]!, 200), day(WEEK[2]!, 160), day(WEEK[3]!, 143), { date: WEEK[4]!, proteinG: 300 }],
    }), parseISODate(WEEK[0]!));
    // lifts 3/5·35 = 21, z2 .5·25 = 12.5, key 0, protein 4/7·15 = 8.57 (day 5 counts: trend target exists), logging 4/7·10 = 5.71
    expect(s.score).toBe(Math.round(21 + 12.5 + (4 / 7) * 15 + (4 / 7) * 10));
    expect(s.label).toBe('Building');
    const c = Object.fromEntries(s.components.map((x) => [x.key, x]));
    expect(c.lifting!.amount).toBe(3);
    expect(c.z2!.amount).toBe(180);
    expect(c.protein!.amount).toBe(4);
    expect(c.logging!.amount).toBe(4);
    expect(c.key!.status).toBe('behind');
  });

  test('lifts and rides beyond target are capped', () => {
    const s = weekScore(input({
      now: after,
      liftDates: [...WEEK, WEEK[0]!],
      rides: [{ date: WEEK[0]!, type: 'z2', minutes: 900 }, { date: WEEK[1]!, type: 'tempo', minutes: 60 }, { date: WEEK[3]!, type: 'vo2', minutes: 60 }],
    }), parseISODate(WEEK[0]!));
    expect(s.components.find((c) => c.key === 'lifting')!.ratio).toBe(1);
    expect(s.components.find((c) => c.key === 'z2')!.ratio).toBe(1);
    expect(s.components.find((c) => c.key === 'key')!.ratio).toBe(1);
  });

  test('no weight data at all → protein weight is redistributed', () => {
    const s = weekScore(input({
      now: after,
      liftDates: WEEK.slice(0, 5),
      rides: [{ date: WEEK[5]!, type: 'z2', minutes: 360 }, { date: WEEK[2]!, type: 'tempo', minutes: 60 }],
      days: [{ date: WEEK[0]!, proteinG: 200 }],
    }), parseISODate(WEEK[0]!));
    const p = s.components.find((c) => c.key === 'protein')!;
    expect(p.active).toBe(false);
    expect(p.weight).toBe(0);
    // (35 + 25 + 15) / 85 of the total; logging 0
    expect(s.score).toBe(Math.round((75 / 85) * 100));
    expect(s.components.reduce((t, c) => t + c.weight, 0)).toBeCloseTo(100);
  });

  test('days before the first weigh-in have no protein target and count as 0', () => {
    const s = weekScore(input({
      now: after,
      days: [{ date: WEEK[0]!, proteinG: 200 }, day(WEEK[3]!, 200), { date: WEEK[4]!, proteinG: 200 }],
    }), parseISODate(WEEK[0]!));
    expect(s.components.find((c) => c.key === 'protein')!.amount).toBe(2);
  });

  test('zero targets drop out (no queue, no Z2 target)', () => {
    const s = weekScore({ ...input({ now: after, days: WEEK.map((d) => day(d, 160)) }), targets: { ...targets, liftsPerWeek: 0, z2MinutesPerWeek: 0, keyRidesPerWeek: 0 } }, parseISODate(WEEK[0]!));
    expect(s.score).toBe(100);
  });

  test('current week: left, status, max and projected', () => {
    const now = new Date(2026, 11, 2, 18); // Wednesday evening, day 3
    const s = weekScore(input({
      now,
      liftDates: [WEEK[0]!, WEEK[1]!],
      rides: [{ date: WEEK[0]!, type: 'z2', minutes: 90 }],
      days: [day(WEEK[0]!, 160), day(WEEK[1]!, 160)],
    }));
    expect(s.final).toBe(false);
    expect(s.elapsed).toBe(3);
    expect(s.left).toEqual(['3 lifts', '270 min Z2', 'key ride']);
    const c = Object.fromEntries(s.components.map((x) => [x.key, x]));
    // expected after 2 full days: lifts 5·2/7 = 1.43 → floor 1 → 2 is on track
    expect(c.lifting!.status).toBe('on-track');
    // Z2 expected 103 min, 90 ≥ 85% → on track
    expect(c.z2!.status).toBe('on-track');
    expect(c.protein!.status).toBe('on-track');
    // Everything still reachable: today + 4 days left covers 3 lifts, 5 more protein/weigh-in days
    expect(s.max).toBe(100);
    // Same rate: lifts 2·7/3 = 4.67 of 5, z2 210/360, key 0, protein & logging 2·7/3 of 7
    const proj = (14 / 15) * 35 + (210 / 360) * 25 + 0 + (2 / 3) * 15 + (2 / 3) * 10;
    expect(s.projected).toBe(Math.round(proj));
    expect(s.score).toBeLessThan(s.projected);
  });

  test('current week: max is limited by the days left', () => {
    const now = new Date(2026, 11, 6, 9); // Sunday morning
    const s = weekScore(input({ now, liftDates: [WEEK[0]!] }));
    // one lift + today = 2/5 lifts at most; no weight data → protein redistributed (÷ 85)
    const lifting = s.components.find((c) => c.key === 'lifting')!;
    expect(lifting.status).toBe('behind');
    expect(s.max).toBeLessThan(100);
    expect(s.max).toBe(Math.round((((2 / 5) * 35 + 25 + 15 + (1 / 7) * 10) / 85) * 100));
  });
});

describe('scoreLabel', () => {
  test.each([
    [100, 'Elite week'], [90, 'Elite week'], [89, 'Strong week'], [75, 'Strong week'], [74, 'Solid week'],
    [60, 'Solid week'], [59, 'Building'], [40, 'Building'], [39, 'Reset week'], [0, 'Reset week'],
  ])('%i → %s', (n, l) => expect(scoreLabel(n)).toBe(l));
});

test('plannedLifts: queue length capped at 5', () => {
  expect(plannedLifts(3)).toBe(3);
  expect(plannedLifts(8)).toBe(5);
  expect(plannedLifts(0)).toBe(0);
});

describe('scoreHistory', () => {
  test('completed weeks from the first data week, oldest first', () => {
    const rides: RideLog[] = [{ date: '2026-11-18', type: 'z2', minutes: 360 }];
    const idx = indexScoreInput(input({ now: new Date(2026, 11, 2), rides }));
    const h = scoreHistory(idx);
    expect(h.map((w) => w.start)).toEqual(['2026-11-16', '2026-11-23']);
    expect(h.every((w) => w.final)).toBe(true);
    expect(h[0]!.score).toBeGreaterThan(0);
    expect(h[1]!.score).toBe(0);
    expect(scoreHistory(idx, 1).map((w) => w.start)).toEqual(['2026-11-23']);
  });

  test('no data → no history', () => {
    expect(scoreHistory(indexScoreInput(input({ now: after })))).toEqual([]);
  });

  test('scoreWeek on a future week is empty', () => {
    const idx = indexScoreInput(input({ now: parseISODate('2026-11-25') }));
    expect(scoreWeek(idx, parseISODate(WEEK[0]!)).elapsed).toBe(0);
  });
});

describe('weekStreak', () => {
  const w = (...scores: number[]) => scores.map((score) => ({ score }));

  test('counts back from last week', () => {
    const s = weekStreak(w(80, 50, 72, 90, 70), { score: 30 });
    expect(s.completed).toBe(3);
    expect(s.alive).toBe(false);
    expect(s.current).toBe(3);
    expect(s.need).toBe(40);
    expect(s.best).toBe(3);
  });

  test('current week ≥ 70 extends it', () => {
    const s = weekStreak(w(80, 75), { score: 71 });
    expect(s).toEqual({ completed: 2, alive: true, current: 3, need: 0, best: 3 });
  });

  test('a low current week never breaks the streak', () => {
    expect(weekStreak(w(80, 75), { score: 0 }).completed).toBe(2);
  });

  test('best-ever streak from older history', () => {
    const s = weekStreak(w(70, 71, 72, 73, 10, 80), { score: 0 });
    expect(s.completed).toBe(1);
    expect(s.best).toBe(4);
  });

  test('last week missed → 0', () => {
    expect(weekStreak(w(90, 90, 20), { score: 50 }).completed).toBe(0);
  });
});
