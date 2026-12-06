import { describe, expect, test } from 'vitest';
import { evaluateGoal, goalProgress, isReached, linearFit, projectGoal, type SeriesPoint } from './goals';
import { parseISODate, toISODate } from './week';

const TODAY = '2026-12-06';
const daysAgo = (n: number) => {
  const d = parseISODate(TODAY);
  d.setDate(d.getDate() - n);
  return toISODate(d);
};
/** One point every `step` days for the last `span` days, value = f(daysAgo). */
const series = (span: number, step: number, f: (ago: number) => number): SeriesPoint[] => {
  const out: SeriesPoint[] = [];
  for (let ago = span; ago >= 0; ago -= step) out.push({ date: daysAgo(ago), value: f(ago) });
  return out;
};

describe('goalProgress', () => {
  test('losing weight', () => {
    expect(goalProgress(90, 85, 80)).toBe(0.5);
    expect(goalProgress(90, 92, 80)).toBe(0);
    expect(goalProgress(90, 78, 80)).toBe(1);
  });
  test('gaining strength', () => {
    expect(goalProgress(100, 110, 140)).toBe(0.25);
    expect(goalProgress(100, 150, 140)).toBe(1);
  });
  test('start equal to target counts as done', () => {
    expect(goalProgress(80, 80, 80)).toBe(1);
  });
});

test('isReached respects direction', () => {
  expect(isReached(90, 80, 80)).toBe(true);
  expect(isReached(90, 81, 80)).toBe(false);
  expect(isReached(100, 140, 140)).toBe(true);
  expect(isReached(100, 139, 140)).toBe(false);
});

test('linearFit recovers slope and intercept', () => {
  expect(linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])).toEqual({ slope: 2, intercept: 1 });
  expect(linearFit([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toBeNull();
  expect(linearFit([{ x: 1, y: 1 }])).toBeNull();
});

describe('projectGoal', () => {
  test('losing 0.5 kg/week from 85 → 80 kg in 10 weeks', () => {
    const s = series(35, 1, (ago) => 85 + (ago * 0.5) / 7);
    const p = projectGoal(s, 80, TODAY);
    expect(p?.days).toBe(70);
    expect(p?.eta).toBe('2027-02-14');
    expect(p?.perWeek).toBeCloseTo(-0.5, 5);
  });
  test('gaining e1RM, one session a week', () => {
    const s = series(35, 7, (ago) => 100 - (ago / 7) * 2.5); // +2.5 per week, 100 today
    const p = projectGoal(s, 110, TODAY);
    expect(p?.days).toBe(28);
  });
  test('trending the wrong way → null', () => {
    const s = series(28, 2, (ago) => 85 - ago * 0.05); // gaining
    expect(projectGoal(s, 80, TODAY)).toBeNull();
  });
  test('flat → null', () => {
    expect(projectGoal(series(28, 2, () => 85), 80, TODAY)).toBeNull();
  });
  test('too few points or too short a span → null', () => {
    expect(projectGoal(series(21, 7, (ago) => 85 + ago * 0.1), 80, TODAY)).not.toBeNull(); // 4 points over 3 weeks is enough
    expect(projectGoal(series(6, 2, (ago) => 85 + ago * 0.1), 80, TODAY)).toBeNull(); // span 6 < 10
    expect(projectGoal(series(14, 7, (ago) => 85 + ago * 0.1), 80, TODAY)).toBeNull(); // 3 points
  });
  test('ignores data older than the window', () => {
    const old = series(120, 1, (ago) => 100 - ago * 0.1).filter((p) => p.date < daysAgo(50)); // old gain
    const recent = series(30, 1, (ago) => 85 + ago * 0.05); // recent loss
    expect(projectGoal([...old, ...recent], 80, TODAY)).not.toBeNull();
  });
  test('absurdly slow → null', () => {
    const s = series(35, 1, (ago) => 85 + ago * 0.0001);
    expect(projectGoal(s, 60, TODAY)).toBeNull();
  });
});

describe('evaluateGoal', () => {
  const losing = series(35, 1, (ago) => 85 + (ago * 0.5) / 7); // eta 2027-02-14

  test('on pace, ahead of the target date', () => {
    const e = evaluateGoal({ series: losing, target: 80, today: TODAY, start: 90, targetDate: '2027-04-01' });
    expect(e).toMatchObject({ status: 'on-pace', eta: '2027-02-14', pace: 'ahead', current: 85, progress: 0.5 });
  });
  test('behind the target date', () => {
    expect(evaluateGoal({ series: losing, target: 80, today: TODAY, start: 90, targetDate: '2027-01-15' }).pace).toBe('behind');
  });
  test('within a week of the target date is on track', () => {
    expect(evaluateGoal({ series: losing, target: 80, today: TODAY, start: 90, targetDate: '2027-02-10' }).pace).toBe('on-track');
  });
  test('no target date → no pace', () => {
    expect(evaluateGoal({ series: losing, target: 80, today: TODAY }).pace).toBeUndefined();
  });
  test('reached', () => {
    expect(evaluateGoal({ series: losing, target: 86, today: TODAY, start: 90 })).toMatchObject({ status: 'reached', progress: 1 });
  });
  test('wrong way → off-track, behind if dated', () => {
    const gaining = series(28, 1, (ago) => 85 - ago * 0.05);
    expect(evaluateGoal({ series: gaining, target: 80, today: TODAY, start: 84, targetDate: '2027-06-01' })).toMatchObject({
      status: 'off-track',
      pace: 'behind',
      progress: 0,
    });
  });
  test('not enough data', () => {
    expect(evaluateGoal({ series: [{ date: TODAY, value: 85 }], target: 80, today: TODAY }).status).toBe('need-data');
    expect(evaluateGoal({ series: [], target: 80, today: TODAY })).toEqual({ target: 80, progress: 0, status: 'need-data' });
  });
  test('start defaults to the first point on or after startDate', () => {
    const e = evaluateGoal({ series: losing, target: 80, today: TODAY, startDate: daysAgo(14) });
    expect(e.start).toBe(86);
  });
  test('explicit current overrides the last point', () => {
    expect(evaluateGoal({ series: losing, target: 80, today: TODAY, start: 90, current: 82 }).progress).toBeCloseTo(0.8, 5);
  });
});
