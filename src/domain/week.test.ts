import { describe, expect, test } from 'vitest';
import { dayIndex, daysBetween, isSameWeek, parseISODate, startOfWeek, toISODate } from './week';

describe('week', () => {
  test('toISODate formats local date with zero padding', () => {
    expect(toISODate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  test('parseISODate returns local midnight', () => {
    const d = parseISODate('2026-12-06');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(6);
    expect(d.getHours()).toBe(0);
  });

  test('startOfWeek is Monday', () => {
    // 2026-12-06 is a Sunday
    expect(toISODate(startOfWeek(new Date(2026, 11, 6, 15)))).toBe('2026-11-30');
    expect(toISODate(startOfWeek(new Date(2026, 11, 7, 8)))).toBe('2026-12-07');
  });

  test('dayIndex: Monday 0 … Sunday 6', () => {
    expect(dayIndex(new Date(2026, 11, 7))).toBe(0);
    expect(dayIndex(new Date(2026, 11, 6))).toBe(6);
  });

  test('daysBetween counts calendar days', () => {
    expect(daysBetween('2026-11-30', '2026-12-06')).toBe(6);
    expect(daysBetween('2026-12-06', '2026-11-30')).toBe(-6);
  });

  test('isSameWeek', () => {
    expect(isSameWeek(new Date(2026, 11, 1), new Date(2026, 11, 6))).toBe(true);
    expect(isSameWeek(new Date(2026, 11, 6), new Date(2026, 11, 7))).toBe(false);
  });
});
