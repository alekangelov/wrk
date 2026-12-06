import { describe, expect, test } from 'vitest';
import { formatPlates, platesFor } from './plates';

describe('platesFor', () => {
  test('kg: greedy heaviest first', () => {
    expect(platesFor(102.5, 'kg')).toEqual({ perSide: [25, 15, 1.25], leftover: 0, belowBar: false });
    expect(platesFor(60, 'kg').perSide).toEqual([20]);
    expect(platesFor(82.5, 'kg').perSide).toEqual([25, 5, 1.25]);
  });

  test('lb: standard plates', () => {
    expect(platesFor(225, 'lb').perSide).toEqual([45, 45]);
    expect(platesFor(185, 'lb').perSide).toEqual([45, 25]);
    expect(platesFor(140, 'lb')).toEqual({ perSide: [45, 2.5], leftover: 0, belowBar: false });
  });

  test('empty bar and below bar', () => {
    expect(platesFor(20, 'kg')).toEqual({ perSide: [], leftover: 0, belowBar: false });
    expect(platesFor(15, 'kg').belowBar).toBe(true);
  });

  test('reports leftover when not exactly loadable', () => {
    const r = platesFor(61, 'kg');
    expect(r.perSide).toEqual([20]);
    expect(r.leftover).toBe(1);
  });

  test('custom bar and plates', () => {
    expect(platesFor(50, 'kg', 15, [10, 5]).perSide).toEqual([10, 5]);
    expect(platesFor(50, 'kg', 15, [10, 5]).leftover).toBe(5);
  });
});

describe('formatPlates', () => {
  test('formats per side', () => {
    expect(formatPlates(platesFor(82.5, 'kg'), 'kg')).toBe('25 + 5 + 1.25 / side');
    expect(formatPlates(platesFor(20, 'kg'), 'kg')).toBe('Bar only');
    expect(formatPlates(platesFor(10, 'kg'), 'kg')).toBe('');
    expect(formatPlates(platesFor(61, 'kg'), 'kg')).toBe('20 / side · 1 kg not loadable');
  });
});
