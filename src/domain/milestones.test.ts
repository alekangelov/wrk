import { describe, expect, test } from 'vitest';
import {
  cumulative, evaluateMilestones, newlyUnlocked, pendingCelebrations, prDates, runningMax, sortMilestones, visibleMilestones,
  type Milestone, type MilestoneInput, type MilestoneLift,
} from './milestones';
import { isPr, sessionPrs } from './prs';
import type { Exposure, LoggedSet } from './types';

const s = (weightKg: number, reps: number, done = true): LoggedSet => ({ weightKg, reps, done });
const x = (date: string, ...sets: LoggedSet[]): Exposure => ({ date, sets });

function input(p: Partial<MilestoneInput> = {}): MilestoneInput {
  return { today: '2026-12-06', lifts: [], sessions: [], rides: [], trend: [], weeks: [], unit: 'kg', ...p };
}
const lift = (id: string, history: Exposure[], extra: Partial<MilestoneLift> = {}): MilestoneLift => ({ id, name: id, kind: 'barbell', unit: 'kg', history, ...extra });
const byId = (ms: Milestone[], id: string) => ms.find((m) => m.id === id);

describe('timelines', () => {
  test('cumulative merges same-day events', () => {
    expect(cumulative([{ date: '2026-01-02', amount: 2 }, { date: '2026-01-01', amount: 1 }, { date: '2026-01-02', amount: 3 }])).toEqual([
      { date: '2026-01-01', value: 1 },
      { date: '2026-01-02', value: 6 },
    ]);
  });
  test('runningMax keeps only new highs', () => {
    expect(runningMax([{ date: 'a', value: 5 }, { date: 'b', value: 3 }, { date: 'c', value: 7 }]).map((p) => p.value)).toEqual([5, 7]);
  });
});

describe('prDates', () => {
  test('matches sessionPrs exposure by exposure', () => {
    const h = [
      x('2026-01-01', s(100, 5), s(100, 5), s(90, 8)),
      x('2026-01-03', s(100, 5), s(100, 6)),
      x('2026-01-05', s(100, 5), s(80, 9, false)),
      x('2026-01-07', s(80, 10), s(102.5, 5)),
      x('2026-01-09', s(102.5, 5)),
      x('2026-01-11', s(0, 12), s(0, 15)),
    ];
    const expected = h.filter((e, i) => sessionPrs(h.slice(0, i), e.sets).some(isPr)).map((e) => e.date);
    expect(prDates(h)).toEqual(expected);
    expect(expected).toEqual(['2026-01-03', '2026-01-07', '2026-01-11']);
  });
  test('first exposure is never a PR', () => {
    expect(prDates([x('2026-01-01', s(100, 5), s(105, 5))])).toEqual([]);
  });
});

describe('strength', () => {
  test('big-lift e1RM tiers only for lifts with history; unlock date = first crossing', () => {
    const ms = evaluateMilestones(input({
      lifts: [lift('bench', [x('2026-01-01', s(70, 5)), x('2026-02-01', s(80, 3)), x('2026-03-01', s(75, 5))])],
    }));
    // e1RM: 81.7 → 88 → 87.5
    expect(byId(ms, 'e1rm-bench-60kg')).toMatchObject({ unlocked: true, date: '2026-01-01' });
    expect(byId(ms, 'e1rm-bench-80kg')).toMatchObject({ unlocked: true, date: '2026-01-01', title: 'Bench 80 kg' });
    expect(byId(ms, 'e1rm-bench-100kg')).toMatchObject({ unlocked: false, current: 88 });
    expect(byId(ms, 'e1rm-bench-100kg')!.date).toBeUndefined();
    expect(ms.some((m) => m.id.startsWith('e1rm-squat'))).toBe(false);
  });

  test('lb lifts use lb tiers', () => {
    const ms = evaluateMilestones(input({ lifts: [lift('squat', [x('2026-01-01', s(225, 1))], { unit: 'lb' })] }));
    expect(byId(ms, 'e1rm-squat-225lb')!.unlocked).toBe(true);
    expect(byId(ms, 'e1rm-squat-275lb')!.unlocked).toBe(false);
    expect(byId(ms, 'e1rm-squat-100kg')).toBeUndefined();
  });

  test('plate clubs need a set actually lifted, not an estimate', () => {
    // 95 × 8 is an e1RM of ~120, but nothing ≥ 100 kg was on the bar.
    const ms = evaluateMilestones(input({ lifts: [lift('row', [x('2026-01-01', s(95, 8), s(100, 0))])] }));
    expect(byId(ms, 'plates-1')).toMatchObject({ unlocked: true, date: '2026-01-01' });
    expect(byId(ms, 'plates-2')).toMatchObject({ unlocked: false, current: 95, target: 100 });
  });

  test('plate clubs ignore non-barbell lifts and work across units', () => {
    const ms = evaluateMilestones(input({
      unit: 'kg',
      lifts: [lift('leg-press', [x('2026-01-01', s(200, 10))], { kind: 'machine' }), lift('bench', [x('2026-01-02', s(225, 1))], { unit: 'lb' })],
    }));
    expect(byId(ms, 'plates-2')!.unlocked).toBe(true); // 225 lb = 2 plates
    expect(byId(ms, 'plates-3')!.unlocked).toBe(false);
  });

  test('PR count', () => {
    const ms = evaluateMilestones(input({ lifts: [lift('bench', [x('2026-01-01', s(60, 5)), x('2026-01-02', s(62.5, 5))])] }));
    expect(byId(ms, 'prs-1')).toMatchObject({ unlocked: true, date: '2026-01-02' });
    expect(byId(ms, 'prs-10')).toMatchObject({ unlocked: false, current: 1 });
  });
});

describe('volume, riding, consistency', () => {
  test('sets and sessions accumulate', () => {
    const sessions = Array.from({ length: 12 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, sets: 10 }));
    const ms = evaluateMilestones(input({ sessions }));
    expect(byId(ms, 'sets-100')).toMatchObject({ unlocked: true, date: '2026-01-10' });
    expect(byId(ms, 'sessions-10')).toMatchObject({ unlocked: true, date: '2026-01-10' });
    expect(byId(ms, 'sessions-50')).toMatchObject({ unlocked: false, current: 12 });
  });

  test('Z2 hours and key rides', () => {
    const ms = evaluateMilestones(input({
      rides: [
        { date: '2026-01-01', type: 'z2', minutes: 300 },
        { date: '2026-01-03', type: 'easy', minutes: 600 },
        { date: '2026-01-05', type: 'z2', minutes: 300 },
        { date: '2026-01-06', type: 'tempo', minutes: 60 },
      ],
    }));
    expect(byId(ms, 'z2-10h')).toMatchObject({ unlocked: true, date: '2026-01-05' });
    expect(byId(ms, 'key-1')).toMatchObject({ unlocked: true, date: '2026-01-06' });
  });

  test('week streak and elite week from scores', () => {
    const weeks = [80, 75, 40, 70, 71, 72, 95].map((score, i) => ({ date: `2026-02-${String(i + 1).padStart(2, '0')}`, score, final: true }));
    weeks.push({ date: '2026-02-10', score: 20, final: false }); // unfinished week doesn't break it
    const ms = evaluateMilestones(input({ weeks }));
    expect(byId(ms, 'streak-4')).toMatchObject({ unlocked: true, date: '2026-02-07' });
    expect(byId(ms, 'streak-12')).toMatchObject({ unlocked: false, current: 4 });
    expect(byId(ms, 'elite-1')).toMatchObject({ unlocked: true, date: '2026-02-07' });
  });

  test('an unfinished week that already scores 70 extends the streak', () => {
    const weeks = [80, 80, 80].map((score, i) => ({ date: `2026-02-0${i + 1}`, score, final: true }));
    weeks.push({ date: '2026-02-05', score: 70, final: false });
    expect(byId(evaluateMilestones(input({ weeks })), 'streak-4')).toMatchObject({ unlocked: true, date: '2026-02-05' });
  });
});

describe('body', () => {
  const trend = [
    { date: '2026-01-01', trend: 90 },
    { date: '2026-01-10', trend: 87.9 },
    { date: '2026-01-20', trend: 88.5 },
    { date: '2026-02-01', trend: 85.5 },
  ];

  test('every 2 kg toward a cut goal, then the goal', () => {
    const ms = evaluateMilestones(input({ trend, weightGoal: { targetKg: 84, startKg: 90, startDate: '2026-01-01' } }));
    expect(byId(ms, 'body-down-84-2')).toMatchObject({ unlocked: true, date: '2026-01-10', title: '2 kg down' });
    expect(byId(ms, 'body-down-84-4')).toMatchObject({ unlocked: true, date: '2026-02-01' });
    expect(byId(ms, 'body-down-84-6')).toBeUndefined(); // 6 kg is the goal itself
    expect(byId(ms, 'body-down-84-reached')).toMatchObject({ unlocked: false, target: 6 });
    expect(byId(ms, 'body-down-84-reached')!.current).toBeCloseTo(4.5);
  });

  test('goal reached; start defaults to the trend at the start date', () => {
    const ms = evaluateMilestones(input({ trend, weightGoal: { targetKg: 86, startDate: '2026-01-01' } }));
    expect(byId(ms, 'body-down-86-reached')).toMatchObject({ unlocked: true, date: '2026-02-01' });
  });

  test('gain goals count upward', () => {
    const ms = evaluateMilestones(input({ trend: [{ date: '2026-01-01', trend: 70 }, { date: '2026-02-01', trend: 72.1 }], weightGoal: { targetKg: 75 } }));
    expect(byId(ms, 'body-up-75-2')!.unlocked).toBe(true);
    expect(byId(ms, 'body-up-75-4')!.unlocked).toBe(false);
  });

  test('no goal → no body milestones', () => {
    expect(evaluateMilestones(input({ trend })).some((m) => m.category === 'body')).toBe(false);
  });
});

describe('lists', () => {
  const m = (id: string, unlocked: boolean, pct: number, date?: string, ladder = id, target = 1): Milestone => ({
    id, title: id, description: '', category: 'volume', icon: 'sets', ladder, unit: '', current: pct * target, target, unlocked, pct, ...(date ? { date } : {}),
  });

  test('sort: unlocked newest first, then locked by progress', () => {
    const out = sortMilestones([m('a', false, 0.2), m('b', true, 1, '2026-01-01'), m('c', false, 0.9), m('d', true, 1, '2026-03-01'), m('e', true, 1)]);
    expect(out.map((x) => x.id)).toEqual(['d', 'b', 'e', 'c', 'a']);
  });

  test('visible: unlocked + next locked tier per ladder', () => {
    const ms = [m('s100', true, 1, '2026-01-01', 'sets', 100), m('s500', false, 0.4, undefined, 'sets', 500), m('s1000', false, 0.2, undefined, 'sets', 1000)];
    expect(visibleMilestones(ms).map((x) => x.id)).toEqual(['s100', 's500']);
  });

  test('pending celebrations: none until initialised', () => {
    const ms = [m('a', true, 1), m('b', true, 1), m('c', false, 0.5)];
    expect(pendingCelebrations(ms, undefined)).toEqual([]);
    expect(pendingCelebrations(ms, ['a']).map((x) => x.id)).toEqual(['b']);
  });

  test('newly unlocked', () => {
    expect(newlyUnlocked([m('a', true, 1), m('b', false, 0.5)], [m('a', true, 1), m('b', true, 1)]).map((x) => x.id)).toEqual(['b']);
  });
});
