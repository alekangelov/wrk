import { describe, expect, test } from 'vitest';
import {
  adjustCurrent, adjusted, buildPlan, clock, elapsedSec, isPreset, newTimer, pause, positionAt, resume, rideMinutes, skipSegment, start,
  totalSeconds,
} from './intervals';

describe('presets', () => {
  test('tempo 3×12: 10 warm-up, 3×12 with 4 easy between, 10 cool-down', () => {
    const p = buildPlan('tempo');
    expect(p.rideType).toBe('tempo');
    expect(p.segments.map((s) => [s.kind, s.seconds / 60])).toEqual([
      ['warmup', 10], ['work', 12], ['recover', 4], ['work', 12], ['recover', 4], ['work', 12], ['cooldown', 10],
    ]);
    expect(totalSeconds(p.segments)).toBe(64 * 60);
    expect(p.segments[1]!.label).toBe('Tempo 1/3');
    expect(p.segments[1]!.target).toMatch(/Zone 3–4/);
  });

  test('vo2 5×4: 15 min warm-up with openers, 5×4 with 4 easy between', () => {
    const p = buildPlan('vo2');
    const warm = p.segments.filter((s) => s.kind === 'warmup');
    expect(totalSeconds(warm)).toBe(15 * 60);
    expect(warm.filter((s) => s.label.startsWith('Opener'))).toHaveLength(2);
    const work = p.segments.filter((s) => s.kind === 'work');
    expect(work).toHaveLength(5);
    expect(work.every((s) => s.seconds === 240 && s.target.includes('110–120% FTP'))).toBe(true);
    expect(p.segments.filter((s) => s.kind === 'recover')).toHaveLength(4);
    expect(totalSeconds(p.segments)).toBe((15 + 20 + 16 + 10) * 60);
  });

  test('steady presets are one segment of N minutes, clamped', () => {
    expect(buildPlan('z2', { minutes: 75 }).segments).toHaveLength(1);
    expect(totalSeconds(buildPlan('z2', { minutes: 75 }).segments)).toBe(75 * 60);
    expect(totalSeconds(buildPlan('z2').segments)).toBe(60 * 60);
    expect(totalSeconds(buildPlan('z2', { minutes: 1 }).segments)).toBe(5 * 60);
    expect(totalSeconds(buildPlan('z2', { minutes: Number.NaN }).segments)).toBe(60 * 60);
    expect(buildPlan('easy', { minutes: 40 }).rideType).toBe('easy');
  });

  test('isPreset', () => {
    expect(isPreset('vo2')).toBe(true);
    expect(isPreset('nope')).toBe(false);
    expect(isPreset(undefined)).toBe(false);
  });
});

describe('positionAt', () => {
  const segs = buildPlan('tempo').segments;

  test('start, mid-segment and boundaries', () => {
    expect(positionAt(segs, 0)).toMatchObject({ index: 0, inSegment: 0, left: 600, done: false, progress: 0 });
    expect(positionAt(segs, 599)).toMatchObject({ index: 0, left: 1 });
    expect(positionAt(segs, 600)).toMatchObject({ index: 1, inSegment: 0, left: 720 });
    expect(positionAt(segs, 600 + 720 + 30)).toMatchObject({ index: 2, inSegment: 30, left: 210 });
  });

  test('done at and past the end; negative clamps to 0', () => {
    expect(positionAt(segs, 64 * 60)).toMatchObject({ index: segs.length, done: true, progress: 1, left: 0 });
    expect(positionAt(segs, 99_999).done).toBe(true);
    expect(positionAt(segs, -5).index).toBe(0);
  });

  test('progress is overall fraction', () => {
    expect(positionAt(segs, 32 * 60).progress).toBeCloseTo(0.5);
  });

  test('zero-length (skipped) segments are passed over', () => {
    const s = adjusted(segs, [-600]);
    expect(s[0]!.seconds).toBe(0);
    expect(positionAt(s, 0).index).toBe(1);
  });
});

describe('wall-clock timer', () => {
  const t0 = 1_000_000;
  const plan = buildPlan('tempo');

  test('elapsed is 0 before start and follows the wall clock', () => {
    const t = newTimer('tempo');
    expect(elapsedSec(t, t0 + 5000)).toBe(0);
    const s = start(t, t0);
    expect(elapsedSec(s, t0 + 90_000)).toBe(90);
  });

  test('pauses are excluded and survive serialisation', () => {
    let t = start(newTimer('tempo'), t0);
    t = pause(t, t0 + 60_000);
    expect(elapsedSec(t, t0 + 600_000)).toBe(60); // frozen while paused
    t = JSON.parse(JSON.stringify(resume(t, t0 + 120_000))) as typeof t;
    expect(t.pausedAt).toBeUndefined();
    expect(elapsedSec(t, t0 + 180_000)).toBe(120);
    // pausing twice / resuming a running timer are no-ops
    expect(pause(pause(t, t0 + 200_000), t0 + 300_000).pausedAt).toBe(t0 + 200_000);
    expect(resume(t, t0 + 999_999)).toBe(t);
    // start on a paused timer resumes it
    expect(start(pause(t, t0 + 200_000), t0 + 260_000).pausedMs).toBe(120_000);
  });

  test('+30 s / −30 s change only the current segment', () => {
    let t = start(newTimer('tempo'), t0);
    t = adjustCurrent(t, plan, t0 + 100_000, 30);
    expect(adjusted(plan.segments, t.adjust)[0]!.seconds).toBe(630);
    t = adjustCurrent(t, plan, t0 + 100_000, -30);
    t = adjustCurrent(t, plan, t0 + 100_000, -30);
    expect(adjusted(plan.segments, t.adjust)[0]!.seconds).toBe(570);
    expect(adjusted(plan.segments, t.adjust)[1]!.seconds).toBe(720);
  });

  test('−30 s never cuts below time already spent; it just ends the segment', () => {
    let t = start(newTimer('tempo'), t0);
    t = adjustCurrent(t, plan, t0 + 590_000, -30);
    const segs = adjusted(plan.segments, t.adjust);
    expect(segs[0]!.seconds).toBe(590);
    expect(positionAt(segs, elapsedSec(t, t0 + 590_000))).toMatchObject({ index: 1, inSegment: 0 });
  });

  test('skip ends the current segment now', () => {
    let t = start(newTimer('tempo'), t0);
    t = skipSegment(t, plan, t0 + 42_000);
    const segs = adjusted(plan.segments, t.adjust);
    expect(segs[0]!.seconds).toBe(42);
    expect(positionAt(segs, 42)).toMatchObject({ index: 1, left: 720 });
    expect(totalSeconds(segs)).toBe(64 * 60 - 600 + 42);
  });

  test('adjusting a finished plan is a no-op', () => {
    const t = start(newTimer('z2', 5), t0);
    const z2 = buildPlan('z2', { minutes: 5 });
    expect(adjustCurrent(t, z2, t0 + 400_000, 30)).toBe(t);
  });
});

describe('formatting', () => {
  test('clock rounds up remaining seconds', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(2.1)).toBe('0:03');
    expect(clock(720)).toBe('12:00');
    expect(clock(3725)).toBe('1:02:05');
    expect(clock(-3)).toBe('0:00');
  });
  test('rideMinutes', () => {
    expect(rideMinutes(64 * 60)).toBe(64);
    expect(rideMinutes(10)).toBe(1);
    expect(rideMinutes(329)).toBe(5);
  });
});
