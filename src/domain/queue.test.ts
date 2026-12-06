import { expect, test } from 'vitest';
import { advance, completed, current, setNext } from './queue';

const q = { order: ['push1', 'pull1', 'legs', 'push2', 'pull2'], pointer: 0 };

test('current returns session at pointer', () => {
  expect(current(q)).toBe('push1');
  expect(current({ order: [], pointer: 0 })).toBeUndefined();
});

test('advance wraps around', () => {
  expect(current(advance(q))).toBe('pull1');
  expect(current(advance({ ...q, pointer: 4 }))).toBe('push1');
});

test('completing the current session advances', () => {
  expect(current(completed(q, 'push1'))).toBe('pull1');
});

test('completing a different session leaves pointer', () => {
  expect(completed(q, 'legs')).toEqual(q);
});

test('setNext jumps pointer; unknown id is ignored', () => {
  expect(current(setNext(q, 'legs'))).toBe('legs');
  expect(setNext(q, 'nope')).toEqual(q);
});

test('pointer beyond order length is normalised', () => {
  expect(current({ order: ['a', 'b'], pointer: 5 })).toBe('b');
});
