import { describe, expect, test } from 'vitest';
import { suggestRide, summarizeWeek } from './rides';
import type { RideLog } from './types';

// Wednesday 2026-12-02 10:00
const now = new Date(2026, 11, 2, 10);
const targets = { z2MinutesPerWeek: 360, keyRidesPerWeek: 1 };
const rides: RideLog[] = [
  { date: '2026-11-29', type: 'z2', minutes: 90 }, // previous week (Sunday)
  { date: '2026-11-30', type: 'z2', minutes: 75 },
  { date: '2026-12-01', type: 'z2', minutes: 55 },
];
const base = {
  now,
  rides,
  targets,
  liftingToday: false,
  nextIsLegs: false,
  lastKeyType: 'tempo' as const,
  minHoursAfterLegs: 48,
};

describe('summarizeWeek', () => {
  test('only counts this Monday–Sunday week', () => {
    expect(summarizeWeek(rides, now)).toEqual({ z2Minutes: 130, keyRides: 0 });
  });
  test('counts tempo and vo2 as key rides', () => {
    const r: RideLog[] = [...rides, { date: '2026-12-02', type: 'vo2', minutes: 70 }];
    expect(summarizeWeek(r, now).keyRides).toBe(1);
  });
});

describe('suggestRide', () => {
  test('legs fresh, not lifting, key needed → key ride of the other type', () => {
    const s = suggestRide({ ...base, lastLegsAt: new Date(2026, 10, 28, 18) });
    expect(s.kind).toBe('key');
    expect(s.keyType).toBe('vo2');
    expect(s.minutes).toBe(61); // VO2 5×4 plan length
  });

  test('legs < 48 h ago → Z2 sized to remaining week, with unlock time', () => {
    const s = suggestRide({ ...base, lastLegsAt: new Date(2026, 11, 1, 18) });
    expect(s.kind).toBe('z2');
    expect(s.minutes).toBe(45); // (360 - 130) / 5 days = 46 → 45
    expect(s.keyUnlocksAt?.getTime()).toBe(new Date(2026, 11, 3, 18).getTime());
    expect(s.reasons).toContain('Legs 16 h ago');
  });

  test('lifting today → Z2 even when legs are fresh', () => {
    const s = suggestRide({ ...base, liftingToday: true });
    expect(s.kind).toBe('z2');
    expect(s.reasons).toContain('Lifting today: no intervals');
  });

  test('warns when Legs is next and key ride still needed', () => {
    const s = suggestRide({ ...base, liftingToday: true, nextIsLegs: true });
    expect(s.warning).toBe('Do the key ride before Legs');
  });

  test('key ride already done → no key, no warning', () => {
    const r: RideLog[] = [...rides, { date: '2026-12-01', type: 'tempo', minutes: 70 }];
    const s = suggestRide({ ...base, rides: r, nextIsLegs: true });
    expect(s.kind).toBe('z2');
    expect(s.warning).toBeUndefined();
  });

  test('Z2 target met → easy 40', () => {
    const r: RideLog[] = [{ date: '2026-11-30', type: 'z2', minutes: 400 }, { date: '2026-12-01', type: 'tempo', minutes: 60 }];
    const s = suggestRide({ ...base, rides: r });
    expect(s).toMatchObject({ kind: 'easy', minutes: 40 });
  });

  test('Z2 minutes clamp to 40–90', () => {
    const sunday = new Date(2026, 11, 6, 9); // 1 day left, 230 min remaining
    const s = suggestRide({ ...base, now: sunday, liftingToday: true });
    expect(s.minutes).toBe(90);
  });
});
