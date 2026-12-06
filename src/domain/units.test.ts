import { expect, test } from 'vitest';
import { convert, convertIncrement, roundLoad } from './units';

test('convert kg ↔ lb', () => {
  expect(roundLoad(convert(100, 'kg', 'lb'), 'lb')).toBe(220.5);
  expect(roundLoad(convert(225, 'lb', 'kg'), 'kg')).toBe(102);
  expect(convert(80, 'kg', 'kg')).toBe(80);
});

test('convertIncrement maps to loadable steps', () => {
  expect(convertIncrement(2.5, 'kg', 'lb')).toBe(5);
  expect(convertIncrement(1.25, 'kg', 'lb')).toBe(2.5);
  expect(convertIncrement(5, 'lb', 'kg')).toBe(2.5);
  expect(convertIncrement(2.5, 'lb', 'kg')).toBe(1.25);
  expect(convertIncrement(4, 'kg', 'lb')).toBe(10);
});
