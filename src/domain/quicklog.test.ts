import { describe, expect, test } from 'vitest';
import { describeQuickLog, hashQuery, parseQuickLog } from './quicklog';

const TODAY = '2026-12-06';

test('hashQuery', () => {
  expect(hashQuery('#/add?weight=81.2&kcal=600')).toBe('weight=81.2&kcal=600');
  expect(hashQuery('#/add')).toBe('');
});

describe('parseQuickLog', () => {
  test('weight in kg, defaults to today', () => {
    expect(parseQuickLog('weight=81.2', TODAY)).toEqual({ log: { date: TODAY, weightKg: 81.2 }, errors: [], any: true });
  });
  test('weight in lb converts to kg', () => {
    expect(parseQuickLog('weight=180&unit=lb', TODAY).log.weightKg).toBe(81.65);
    expect(parseQuickLog('weight=180%20lb', TODAY).log.weightKg).toBe(81.65);
  });
  test('comma decimals and unit suffixes from Shortcuts', () => {
    expect(parseQuickLog('weight=81,2', TODAY).log.weightKg).toBe(81.2);
    expect(parseQuickLog('weight=81.2%20kg&kcal=650kcal', TODAY).log).toEqual({ date: TODAY, weightKg: 81.2, kcal: 650 });
  });
  test('kcal, protein and ride together, with a date', () => {
    const r = parseQuickLog('kcal=650.4&protein=40&ride=75&type=Z2&date=2026-12-01', TODAY);
    expect(r).toEqual({ log: { date: '2026-12-01', kcal: 650, proteinG: 40, ride: { minutes: 75, type: 'z2' } }, errors: [], any: true });
  });
  test('ride type defaults to z2', () => {
    expect(parseQuickLog('ride=60', TODAY).log.ride).toEqual({ minutes: 60, type: 'z2' });
  });
  test('invalid fields are reported and skipped, valid ones kept', () => {
    const r = parseQuickLog('weight=abc&kcal=650&ride=60&type=sprint&protein=-5', TODAY);
    expect(r.log).toEqual({ date: TODAY, kcal: 650 });
    expect(r.errors).toHaveLength(3);
    expect(r.any).toBe(true);
  });
  test('errors say whether a value is not a number or out of range', () => {
    expect(parseQuickLog('weight=abc', TODAY).errors).toEqual(['Weight "abc" isn\'t a number']);
    expect(parseQuickLog('kcal=99999', TODAY).errors).toEqual(['Calories "99999" is out of range']);
  });
  test('out-of-range values', () => {
    expect(parseQuickLog('weight=8', TODAY).any).toBe(false);
    expect(parseQuickLog('kcal=0', TODAY).any).toBe(false);
    expect(parseQuickLog('ride=2000', TODAY).any).toBe(false);
  });
  test('bad or future date logs nothing', () => {
    expect(parseQuickLog('weight=81&date=2026-02-30', TODAY)).toMatchObject({ any: false, errors: [expect.stringContaining('YYYY-MM-DD')] });
    expect(parseQuickLog('weight=81&date=2026-12-07', TODAY)).toMatchObject({ any: false, errors: [expect.stringContaining('future')] });
  });
  test('empty query', () => {
    expect(parseQuickLog('', TODAY)).toEqual({ log: { date: TODAY }, errors: [], any: false });
  });
});

test('describeQuickLog', () => {
  expect(describeQuickLog({ date: TODAY, weightKg: 81.2, ride: { minutes: 75, type: 'z2' } })).toEqual(['weight 81.2 kg', 'ride Z2 75 min']);
  expect(describeQuickLog({ date: TODAY, kcal: 650, proteinG: 40 })).toEqual(['+650 kcal', '+40 g protein']);
});
