# Plan 1 — Foundation and Domain Logic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the wrk project and implement every piece of training logic (weeks, e1RM, progression, queue, ride suggestions, nutrition, volume) as pure, unit-tested TypeScript.

**Architecture:** `src/domain/*` holds pure functions with no DOM and no database access. Every module is driven by Vitest tests written first. UI and storage (Plans 2–3) only call into these functions.

**Tech Stack:** Node 22, TypeScript (strict), Vite, React (installed now, used in Plan 2), Vitest.

Spec: `docs/superpowers/specs/2026-12-06-wrk-design.md`

---

## File map

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `vitest.config.ts` | Tooling |
| `src/domain/types.ts` | Shared domain types |
| `src/domain/week.ts` | Local-date helpers, Monday-based weeks |
| `src/domain/e1rm.ts` | Epley e1RM, best e1RM for one exposure |
| `src/domain/progression.ts` | Next target, stall detection, cut warning |
| `src/domain/queue.ts` | Session rotation |
| `src/domain/rides.ts` | Weekly ride summary, today's suggestion |
| `src/domain/nutrition.ts` | Weight trend, adaptive TDEE, targets, macros |
| `src/domain/volume.ts` | Hard sets per muscle, last 7 days |
| `src/domain/*.test.ts` | Tests, colocated |

---

### Task 1: Scaffold tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `src/domain/smoke.test.ts`

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "wrk",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run:
```bash
npm install react react-dom dexie
npm install -D typescript vite @vitejs/plugin-react vitest @types/react @types/react-dom vite-plugin-pwa fake-indexeddb
```
Expected: installs without errors; `node_modules/` created (git-ignored).

- [ ] **Step 3: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "noEmit": true
  },
  "include": ["src", "vitest.config.ts"]
}
```

- [ ] **Step 4: Write `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
```

- [ ] **Step 5: Write smoke test `src/domain/smoke.test.ts`**

```ts
import { expect, test } from 'vitest';

test('toolchain runs', () => {
  expect(1 + 1).toBe(2);
});
```

- [ ] **Step 6: Run tests and typecheck**

Run: `npm test && npm run typecheck`
Expected: 1 test passed; tsc exits 0.

- [ ] **Step 7: Delete smoke test and commit**

```bash
rm src/domain/smoke.test.ts
git add package.json package-lock.json tsconfig.json vitest.config.ts
git commit -m "chore: scaffold TypeScript + Vitest tooling"
```

---

### Task 2: Shared types and week helpers

**Files:**
- Create: `src/domain/types.ts`, `src/domain/week.ts`
- Test: `src/domain/week.test.ts`

- [ ] **Step 1: Write `src/domain/types.ts`**

```ts
export type ProgressionType = 'double' | 'fixed';

export type ExerciseKind =
  | 'barbell'
  | 'dumbbell'
  | 'cable'
  | 'machine'
  | 'bodyweight-loaded'
  | 'bodyweight';

export type Muscle =
  | 'chest' | 'back' | 'shoulders' | 'rear-delts' | 'biceps' | 'triceps'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'abs';

export interface LoggedSet {
  weightKg: number;
  reps: number;
  done: boolean;
}

/** All sets of one exercise within one workout. */
export interface Exposure {
  date: string; // YYYY-MM-DD
  sets: LoggedSet[];
  bodyweightKg?: number;
}

export interface Prescription {
  sets: number;
  repMin: number;
  repMax: number;
}

export interface ExerciseRule {
  increment: number;
  progression: ProgressionType;
  kind: ExerciseKind;
}

export type RideType = 'z2' | 'easy' | 'tempo' | 'vo2' | 'other';
export type KeyRideType = 'tempo' | 'vo2';

export interface RideLog {
  date: string; // YYYY-MM-DD
  type: RideType;
  minutes: number;
}

export type Phase = 'cut' | 'maintain' | 'bulk';

export interface DayEntry {
  date: string; // YYYY-MM-DD
  weightKg?: number;
  kcal?: number;
  proteinG?: number;
}
```

- [ ] **Step 2: Write the failing test `src/domain/week.test.ts`**

```ts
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
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/domain/week.test.ts`
Expected: FAIL — cannot resolve `./week`.

- [ ] **Step 4: Write `src/domain/week.ts`**

```ts
const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Monday = 0 … Sunday = 6 */
export function dayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - dayIndex(r));
  return r;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

export function isSameWeek(a: Date, b: Date): boolean {
  return startOfWeek(a).getTime() === startOfWeek(b).getTime();
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/domain/week.test.ts`
Expected: 6 passed.

- [ ] **Step 6: Commit**

```bash
git add src/domain/types.ts src/domain/week.ts src/domain/week.test.ts
git commit -m "feat(domain): shared types and week helpers"
```

---

### Task 3: e1RM

**Files:**
- Create: `src/domain/e1rm.ts`
- Test: `src/domain/e1rm.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { expect, test } from 'vitest';
import { bestE1rm, e1rm } from './e1rm';

test('e1rm uses Epley, rounded to 0.1', () => {
  expect(e1rm(100, 5)).toBe(116.7);
  expect(e1rm(100, 1)).toBe(100);
  expect(e1rm(100, 0)).toBe(0);
});

test('bestE1rm takes best done set', () => {
  const ex = {
    date: '2026-12-01',
    sets: [
      { weightKg: 80, reps: 5, done: true },
      { weightKg: 85, reps: 3, done: true },
      { weightKg: 90, reps: 5, done: false },
    ],
  };
  expect(bestE1rm(ex, 'barbell')).toBe(93.5);
});

test('bestE1rm adds bodyweight for loaded bodyweight lifts', () => {
  const ex = { date: '2026-12-01', bodyweightKg: 80, sets: [{ weightKg: 12.5, reps: 6, done: true }] };
  expect(bestE1rm(ex, 'bodyweight-loaded')).toBe(111);
});

test('bestE1rm is 0 with no done sets', () => {
  expect(bestE1rm({ date: '2026-12-01', sets: [] }, 'barbell')).toBe(0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/e1rm.test.ts`
Expected: FAIL — cannot resolve `./e1rm`.

- [ ] **Step 3: Write `src/domain/e1rm.ts`**

```ts
import type { ExerciseKind, Exposure } from './types';

const round1 = (n: number) => Math.round(n * 10) / 10;

export function e1rm(weightKg: number, reps: number): number {
  if (reps <= 0) return 0;
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

export function bestE1rm(ex: Exposure, kind: ExerciseKind): number {
  const extra = kind === 'bodyweight-loaded' ? ex.bodyweightKg ?? 0 : 0;
  let best = 0;
  for (const s of ex.sets) {
    if (!s.done) continue;
    best = Math.max(best, e1rm(s.weightKg + extra, s.reps));
  }
  return best;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/e1rm.test.ts`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add src/domain/e1rm.ts src/domain/e1rm.test.ts
git commit -m "feat(domain): Epley e1RM"
```

---

### Task 4: Progression

**Files:**
- Create: `src/domain/progression.ts`
- Test: `src/domain/progression.test.ts`

Rules (spec §4): double progression, fixed reps, stall = last 3 exposures at the same top weight with
non-increasing total reps → deload 10 %; cut mode holds instead of adding load or deloading; cut
warning when ≥ 2 exercises lost reps at the same or lower weight in their latest exposure.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, test } from 'vitest';
import { cutWarning, isStalled, nextTarget, roundTo } from './progression';
import type { Exposure, ExerciseRule, Prescription } from './types';

const ex = (date: string, weight: number, reps: number[], done = reps.map(() => true)): Exposure => ({
  date,
  sets: reps.map((r, i) => ({ weightKg: weight, reps: r, done: done[i] ?? true })),
});

const bench: ExerciseRule = { increment: 2.5, progression: 'fixed', kind: 'barbell' };
const bench4x5: Prescription = { sets: 4, repMin: 5, repMax: 5 };
const ohp: ExerciseRule = { increment: 1.25, progression: 'double', kind: 'barbell' };
const ohp3x8to10: Prescription = { sets: 3, repMin: 8, repMax: 10 };

describe('roundTo', () => {
  test('rounds to nearest increment', () => {
    expect(roundTo(72, 2.5)).toBe(72.5);
    expect(roundTo(45.1, 1.25)).toBe(45);
  });
});

describe('nextTarget', () => {
  test('no history → first', () => {
    expect(nextTarget([], bench4x5, bench, { cut: false })).toEqual({ weightKg: 0, reps: 5, reason: 'first' });
  });

  test('fixed: all sets hit → add increment', () => {
    const h = [ex('2026-12-01', 80, [5, 5, 5, 5])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 82.5, reps: 5, reason: 'increase' });
  });

  test('fixed: missed a rep → hold', () => {
    const h = [ex('2026-12-01', 80, [5, 5, 4, 5])];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 80, reps: 5, reason: 'hold' });
  });

  test('double: all sets at top of range → add increment, reset to repMin', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 51.25, reps: 8, reason: 'increase' });
  });

  test('double: not all at top → hold, aim lowest set +1', () => {
    const h = [ex('2026-12-01', 50, [10, 9, 8])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false })).toEqual({ weightKg: 50, reps: 9, reason: 'hold' });
  });

  test('incomplete sets → hold', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10], [true, true, false])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: false }).reason).toBe('hold');
  });

  test('cut: would increase → cut-hold at same weight', () => {
    const h = [ex('2026-12-01', 50, [10, 10, 10])];
    expect(nextTarget(h, ohp3x8to10, ohp, { cut: true })).toEqual({ weightKg: 50, reps: 10, reason: 'cut-hold' });
  });

  test('stalled → deload 10 %, rounded to increment', () => {
    const h = [
      ex('2026-11-20', 80, [5, 5, 5, 4]),
      ex('2026-11-25', 80, [5, 5, 5, 4]),
      ex('2026-12-01', 80, [5, 5, 4, 4]),
    ];
    expect(nextTarget(h, bench4x5, bench, { cut: false })).toEqual({ weightKg: 72.5, reps: 5, reason: 'deload' });
  });

  test('stalled on a cut → hold, no deload', () => {
    const h = [
      ex('2026-11-20', 80, [5, 5, 5, 4]),
      ex('2026-11-25', 80, [5, 5, 5, 4]),
      ex('2026-12-01', 80, [5, 5, 4, 4]),
    ];
    expect(nextTarget(h, bench4x5, bench, { cut: true }).reason).toBe('hold');
  });
});

describe('isStalled', () => {
  test('needs 3 exposures', () => {
    expect(isStalled([ex('a', 80, [5]), ex('b', 80, [5])])).toBe(false);
  });
  test('rep increase within window → not stalled', () => {
    expect(isStalled([ex('a', 80, [5, 5, 4, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 5, 4])])).toBe(false);
  });
  test('weight change within window → not stalled', () => {
    expect(isStalled([ex('a', 77.5, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 4, 4])])).toBe(false);
  });
  test('same weight, non-increasing reps → stalled', () => {
    expect(isStalled([ex('a', 80, [5, 5, 5, 4]), ex('b', 80, [5, 5, 5, 4]), ex('c', 80, [5, 5, 4, 4])])).toBe(true);
  });
});

describe('cutWarning', () => {
  const dropped = [ex('a', 80, [5, 5, 5, 5]), ex('b', 80, [5, 5, 4, 4])];
  const fine = [ex('a', 80, [5, 5, 5, 5]), ex('b', 80, [5, 5, 5, 5])];
  test('two exercises dropped → true', () => {
    expect(cutWarning([dropped, dropped, fine])).toBe(true);
  });
  test('one exercise dropped → false', () => {
    expect(cutWarning([dropped, fine])).toBe(false);
  });
  test('rep drop at higher weight does not count', () => {
    const heavier = [ex('a', 80, [5, 5, 5, 5]), ex('b', 82.5, [5, 5, 4, 4])];
    expect(cutWarning([heavier, heavier])).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/progression.test.ts`
Expected: FAIL — cannot resolve `./progression`.

- [ ] **Step 3: Write `src/domain/progression.ts`**

```ts
import type { Exposure, ExerciseRule, Prescription } from './types';

export type TargetReason = 'first' | 'increase' | 'hold' | 'deload' | 'cut-hold';

export interface Target {
  weightKg: number;
  reps: number;
  reason: TargetReason;
}

export function roundTo(x: number, increment: number): number {
  return Number((Math.round(x / increment) * increment).toFixed(2));
}

const doneSets = (e: Exposure) => e.sets.filter((s) => s.done);

export function topWeight(e: Exposure): number {
  return doneSets(e).reduce((m, s) => Math.max(m, s.weightKg), 0);
}

export function totalReps(e: Exposure): number {
  return doneSets(e).reduce((t, s) => t + s.reps, 0);
}

/** Last 3 exposures at the same top weight with non-increasing total reps. */
export function isStalled(history: Exposure[]): boolean {
  if (history.length < 3) return false;
  const w = history.slice(-3);
  const [a, b, c] = w as [Exposure, Exposure, Exposure];
  const sameWeight = topWeight(a) === topWeight(b) && topWeight(b) === topWeight(c);
  const noRepGain = totalReps(b) <= totalReps(a) && totalReps(c) <= totalReps(b);
  return sameWeight && noRepGain;
}

export function nextTarget(
  history: Exposure[],
  p: Prescription,
  rule: ExerciseRule,
  opts: { cut: boolean },
): Target {
  const last = history.at(-1);
  if (!last) return { weightKg: 0, reps: p.repMin, reason: 'first' };

  const working = doneSets(last);
  const weight = topWeight(last);
  const goal = rule.progression === 'fixed' ? p.repMin : p.repMax;
  const complete = working.length >= p.sets;
  const allHit = complete && working.every((s) => s.reps >= goal);

  if (allHit) {
    if (opts.cut) return { weightKg: weight, reps: goal, reason: 'cut-hold' };
    return { weightKg: roundTo(weight + rule.increment, rule.increment), reps: p.repMin, reason: 'increase' };
  }

  if (!opts.cut && isStalled(history)) {
    return { weightKg: roundTo(weight * 0.9, rule.increment), reps: p.repMin, reason: 'deload' };
  }

  if (rule.progression === 'fixed' || !complete) {
    return { weightKg: weight, reps: p.repMin, reason: 'hold' };
  }

  const lowest = Math.min(...working.map((s) => s.reps));
  return { weightKg: weight, reps: Math.min(p.repMax, Math.max(p.repMin, lowest + 1)), reason: 'hold' };
}

/**
 * Cut warning: ≥ 2 exercises whose latest exposure has fewer total reps than the one before,
 * at the same or lower top weight.
 */
export function cutWarning(histories: Exposure[][]): boolean {
  let drops = 0;
  for (const h of histories) {
    if (h.length < 2) continue;
    const prev = h[h.length - 2] as Exposure;
    const last = h[h.length - 1] as Exposure;
    if (topWeight(last) <= topWeight(prev) && totalReps(last) < totalReps(prev)) drops++;
  }
  return drops >= 2;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/progression.test.ts`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/domain/progression.ts src/domain/progression.test.ts
git commit -m "feat(domain): double/fixed progression, stall detection, cut warning"
```

---

### Task 5: Queue

**Files:**
- Create: `src/domain/queue.ts`
- Test: `src/domain/queue.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/queue.test.ts`
Expected: FAIL — cannot resolve `./queue`.

- [ ] **Step 3: Write `src/domain/queue.ts`**

```ts
export interface QueueState {
  order: string[];
  pointer: number;
}

export function current(q: QueueState): string | undefined {
  if (q.order.length === 0) return undefined;
  return q.order[q.pointer % q.order.length];
}

export function advance(q: QueueState): QueueState {
  if (q.order.length === 0) return q;
  return { ...q, pointer: (q.pointer + 1) % q.order.length };
}

export function completed(q: QueueState, templateId: string): QueueState {
  return current(q) === templateId ? advance(q) : q;
}

export function setNext(q: QueueState, templateId: string): QueueState {
  const i = q.order.indexOf(templateId);
  return i < 0 ? q : { ...q, pointer: i };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/queue.test.ts`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add src/domain/queue.ts src/domain/queue.test.ts
git commit -m "feat(domain): session queue rotation"
```

---

### Task 6: Rides — weekly summary and today's suggestion

**Files:**
- Create: `src/domain/rides.ts`
- Test: `src/domain/rides.test.ts`

Suggestion rules (spec §4): key ride if one is still needed this week, legs are ≥ `minHoursAfterLegs`
since the last Legs session, and not lifting today. Otherwise Z2 sized to the remaining weekly Z2
minutes spread over the remaining days (rounded to 5, clamped 40–90). Z2 target met → easy 40.
Warn if Legs is next in the queue while the key ride is still needed.

- [ ] **Step 1: Write the failing test**

```ts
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
    expect(s.minutes).toBe(75);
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/rides.test.ts`
Expected: FAIL — cannot resolve `./rides`.

- [ ] **Step 3: Write `src/domain/rides.ts`**

```ts
import type { KeyRideType, RideLog } from './types';
import { dayIndex, isSameWeek, parseISODate } from './week';

export interface RideTargets {
  z2MinutesPerWeek: number;
  keyRidesPerWeek: number;
}

export interface WeekRideSummary {
  z2Minutes: number;
  keyRides: number;
}

export interface SuggestInput {
  now: Date;
  rides: RideLog[];
  targets: RideTargets;
  lastLegsAt?: Date;
  liftingToday: boolean;
  nextIsLegs: boolean;
  lastKeyType: KeyRideType;
  minHoursAfterLegs: number;
}

export interface RideSuggestion {
  kind: 'key' | 'z2' | 'easy';
  minutes: number;
  keyType?: KeyRideType;
  reasons: string[];
  warning?: string;
  keyUnlocksAt?: Date;
}

const KEY_MINUTES = 75;
const EASY_MINUTES = 40;

export function summarizeWeek(rides: RideLog[], now: Date): WeekRideSummary {
  let z2Minutes = 0;
  let keyRides = 0;
  for (const r of rides) {
    if (!isSameWeek(parseISODate(r.date), now)) continue;
    if (r.type === 'z2') z2Minutes += r.minutes;
    if (r.type === 'tempo' || r.type === 'vo2') keyRides++;
  }
  return { z2Minutes, keyRides };
}

export function suggestRide(i: SuggestInput): RideSuggestion {
  const week = summarizeWeek(i.rides, i.now);
  const keyNeeded = week.keyRides < i.targets.keyRidesPerWeek;
  const hoursSinceLegs = i.lastLegsAt ? (i.now.getTime() - i.lastLegsAt.getTime()) / 3_600_000 : Infinity;
  const legsFresh = hoursSinceLegs >= i.minHoursAfterLegs;
  const nextKey: KeyRideType = i.lastKeyType === 'tempo' ? 'vo2' : 'tempo';
  const reasons: string[] = [];
  const warning = i.nextIsLegs && keyNeeded ? 'Do the key ride before Legs' : undefined;

  if (keyNeeded && legsFresh && !i.liftingToday) {
    return { kind: 'key', keyType: nextKey, minutes: KEY_MINUTES, reasons: ['Legs fresh'], warning };
  }

  let keyUnlocksAt: Date | undefined;
  if (keyNeeded && !legsFresh && i.lastLegsAt) {
    reasons.push(`Legs ${Math.round(hoursSinceLegs)} h ago`);
    keyUnlocksAt = new Date(i.lastLegsAt.getTime() + i.minHoursAfterLegs * 3_600_000);
  }
  if (keyNeeded && i.liftingToday) reasons.push('Lifting today: no intervals');

  const remaining = Math.max(0, i.targets.z2MinutesPerWeek - week.z2Minutes);
  if (remaining === 0) {
    return { kind: 'easy', minutes: EASY_MINUTES, reasons: [...reasons, 'Z2 target met'], warning, keyUnlocksAt };
  }

  const daysLeft = 7 - dayIndex(i.now);
  const perDay = Math.round(remaining / daysLeft / 5) * 5;
  const minutes = Math.min(90, Math.max(40, perDay));
  return { kind: 'z2', minutes, reasons, warning, keyUnlocksAt };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/rides.test.ts`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/domain/rides.ts src/domain/rides.test.ts
git commit -m "feat(domain): weekly ride summary and today's ride suggestion"
```

---

### Task 7: Nutrition — trend, adaptive TDEE, targets, macros

**Files:**
- Create: `src/domain/nutrition.ts`
- Test: `src/domain/nutrition.test.ts`

Spec §4. Note: before enough data the fallback TDEE is `trendWeight × 33` (labelled estimate);
this replaces the Mifflin-St Jeor idea, which would need height/age/sex settings (YAGNI).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, test } from 'vitest';
import {
  calorieTarget, cutGuardrail, dayCalorieAdjust, estimateTdee, fallbackTdee, macros, weeklyRatePct, weightTrend,
} from './nutrition';
import type { DayEntry } from './types';

const days = (n: number, f: (i: number) => DayEntry): DayEntry[] => Array.from({ length: n }, (_, i) => f(i));
const date = (i: number) => {
  const d = new Date(2026, 10, 1 + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('weightTrend', () => {
  test('EMA over weigh-ins, skipping missing days', () => {
    const t = weightTrend(
      [{ date: '2026-11-01', weightKg: 80 }, { date: '2026-11-02' }, { date: '2026-11-03', weightKg: 81 }, { date: '2026-11-04', weightKg: 79 }],
      0.5,
    );
    expect(t).toEqual([
      { date: '2026-11-01', trend: 80 },
      { date: '2026-11-03', trend: 80.5 },
      { date: '2026-11-04', trend: 79.75 },
    ]);
  });

  test('sorts input by date', () => {
    const t = weightTrend([{ date: '2026-11-02', weightKg: 82 }, { date: '2026-11-01', weightKg: 80 }], 0.5);
    expect(t[0]).toEqual({ date: '2026-11-01', trend: 80 });
  });
});

describe('estimateTdee', () => {
  test('stable weight → TDEE equals average intake', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80, kcal: 2500 }));
    expect(estimateTdee(d)?.tdee).toBe(2500);
  });

  test('losing 1 kg over 20 days at 2000 kcal → 2385', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80 - i / 20, kcal: 2000 }));
    expect(estimateTdee(d, { alpha: 1 })?.tdee).toBe(2385);
  });

  test('fewer than 14 intake days → null', () => {
    const d = days(21, (i) => ({ date: date(i), weightKg: 80, kcal: i < 13 ? 2500 : undefined }));
    expect(estimateTdee(d)).toBeNull();
  });

  test('only uses the last 21 days', () => {
    const old = days(30, (i) => ({ date: date(i), weightKg: 80, kcal: i < 9 ? 5000 : 2500 }));
    expect(estimateTdee(old)?.tdee).toBe(2500);
  });
});

test('fallbackTdee is 33 kcal per kg', () => {
  expect(fallbackTdee(80)).toBe(2640);
});

test('calorieTarget by phase', () => {
  expect(calorieTarget(2900, 'cut')).toBe(2500);
  expect(calorieTarget(2900, 'maintain')).toBe(2900);
  expect(calorieTarget(2900, 'bulk')).toBe(3150);
});

test('macros: protein and fat per kg, carbs fill the rest', () => {
  expect(macros(2500, 80, 2.0, 0.7)).toEqual({ proteinG: 160, fatG: 56, carbG: 339 });
});

test('dayCalorieAdjust shifts carbs by day type', () => {
  expect(dayCalorieAdjust('key')).toBe(250);
  expect(dayCalorieAdjust('long')).toBe(250);
  expect(dayCalorieAdjust('normal')).toBe(0);
  expect(dayCalorieAdjust('off')).toBe(-250);
});

test('weeklyRatePct over the trend window', () => {
  const r = weeklyRatePct([{ date: '2026-11-22', trend: 82 }, { date: '2026-12-06', trend: 81.18 }]);
  expect(r).toBeCloseTo(-0.5, 2);
  expect(weeklyRatePct([{ date: '2026-11-22', trend: 82 }])).toBeNull();
});

test('cutGuardrail', () => {
  expect(cutGuardrail(-1.2, false)).toBe(true);
  expect(cutGuardrail(-0.6, true)).toBe(true);
  expect(cutGuardrail(-0.6, false)).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/nutrition.test.ts`
Expected: FAIL — cannot resolve `./nutrition`.

- [ ] **Step 3: Write `src/domain/nutrition.ts`**

```ts
import type { DayEntry, Phase } from './types';
import { daysBetween } from './week';

export interface TrendPoint {
  date: string;
  trend: number;
}

const KCAL_PER_KG = 7700;
const WINDOW_DAYS = 21;
const MIN_INTAKE_DAYS = 14;

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function weightTrend(entries: DayEntry[], alpha = 0.1): TrendPoint[] {
  const out: TrendPoint[] = [];
  let t: number | undefined;
  for (const e of [...entries].sort(byDate)) {
    if (e.weightKg === undefined) continue;
    t = t === undefined ? e.weightKg : t + alpha * (e.weightKg - t);
    out.push({ date: e.date, trend: Math.round(t * 1000) / 1000 });
  }
  return out;
}

export function estimateTdee(
  entries: DayEntry[],
  opts: { alpha?: number } = {},
): { tdee: number; daysUsed: number } | null {
  const sorted = [...entries].sort(byDate);
  const lastDate = sorted.at(-1)?.date;
  if (!lastDate) return null;

  const trend = weightTrend(sorted, opts.alpha ?? 0.1);
  const inWindow = <T extends { date: string }>(x: T) => daysBetween(x.date, lastDate) < WINDOW_DAYS;

  const intake = sorted.filter(inWindow).filter((e) => e.kcal !== undefined);
  if (intake.length < MIN_INTAKE_DAYS) return null;

  const tw = trend.filter(inWindow);
  const first = tw[0];
  const last = tw.at(-1);
  if (!first || !last || first.date === last.date) return null;

  const span = daysBetween(first.date, last.date);
  const avgKcal = intake.reduce((s, e) => s + (e.kcal ?? 0), 0) / intake.length;
  const tdee = avgKcal - ((last.trend - first.trend) * KCAL_PER_KG) / span;
  return { tdee: Math.round(tdee / 5) * 5, daysUsed: intake.length };
}

export function fallbackTdee(trendWeightKg: number): number {
  return Math.round(trendWeightKg * 33);
}

export function calorieTarget(tdee: number, phase: Phase): number {
  const delta = phase === 'cut' ? -400 : phase === 'bulk' ? 250 : 0;
  return Math.round((tdee + delta) / 10) * 10;
}

export function macros(
  kcal: number,
  trendWeightKg: number,
  proteinGPerKg: number,
  fatGPerKg: number,
): { proteinG: number; fatG: number; carbG: number } {
  const proteinG = Math.round(trendWeightKg * proteinGPerKg);
  const fatG = Math.round(trendWeightKg * fatGPerKg);
  const carbG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, fatG, carbG };
}

export type DayKind = 'key' | 'long' | 'normal' | 'off';

export function dayCalorieAdjust(kind: DayKind): number {
  return kind === 'key' || kind === 'long' ? 250 : kind === 'off' ? -250 : 0;
}

/** % bodyweight change per week between first and last trend points. */
export function weeklyRatePct(trend: TrendPoint[]): number | null {
  const first = trend[0];
  const last = trend.at(-1);
  if (!first || !last || first.date === last.date) return null;
  const span = daysBetween(first.date, last.date);
  return ((last.trend - first.trend) / first.trend) * 100 * (7 / span);
}

export function cutGuardrail(ratePctPerWeek: number, strengthWarning: boolean): boolean {
  return ratePctPerWeek < -1 || strengthWarning;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/nutrition.test.ts`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/domain/nutrition.ts src/domain/nutrition.test.ts
git commit -m "feat(domain): weight trend, adaptive TDEE, calorie and macro targets"
```

---

### Task 8: Volume — hard sets per muscle

**Files:**
- Create: `src/domain/volume.ts`
- Test: `src/domain/volume.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { expect, test } from 'vitest';
import { setsPerMuscle } from './volume';
import type { Muscle } from './types';

const muscles: Record<string, Muscle[]> = { bench: ['chest', 'triceps'], row: ['back'] };
const now = new Date(2026, 11, 6, 12);

test('counts done sets per muscle in the last 7 days', () => {
  const sets = [
    { exerciseId: 'bench', done: true, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'bench', done: true, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'bench', done: false, at: new Date(2026, 11, 5).getTime() },
    { exerciseId: 'row', done: true, at: new Date(2026, 10, 28).getTime() }, // 8+ days ago
    { exerciseId: 'row', done: true, at: new Date(2026, 11, 1).getTime() },
  ];
  expect(setsPerMuscle(sets, muscles, now)).toEqual({ chest: 2, triceps: 2, back: 1 });
});

test('unknown exercise is ignored', () => {
  expect(setsPerMuscle([{ exerciseId: 'x', done: true, at: now.getTime() }], muscles, now)).toEqual({});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/volume.test.ts`
Expected: FAIL — cannot resolve `./volume`.

- [ ] **Step 3: Write `src/domain/volume.ts`**

```ts
import type { Muscle } from './types';

export interface SetStamp {
  exerciseId: string;
  done: boolean;
  at: number; // epoch ms
}

const WEEK_MS = 7 * 86_400_000;

export function setsPerMuscle(
  sets: SetStamp[],
  musclesByExercise: Record<string, Muscle[]>,
  now: Date,
): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  const from = now.getTime() - WEEK_MS;
  for (const s of sets) {
    if (!s.done || s.at < from || s.at > now.getTime()) continue;
    for (const m of musclesByExercise[s.exerciseId] ?? []) out[m] = (out[m] ?? 0) + 1;
  }
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/volume.test.ts`
Expected: 2 passed.

- [ ] **Step 5: Full suite, typecheck, commit**

Run: `npm test && npm run typecheck`
Expected: all tests pass; tsc exits 0.

```bash
git add src/domain/volume.ts src/domain/volume.test.ts
git commit -m "feat(domain): hard sets per muscle over the last 7 days"
```

---

## Next plans

- **Plan 2 — Data and UI:** Dexie schema + seed program + repo + backup; app shell, tokens, tab bar,
  Today, Workout, Progress, Log, Settings and program editor.
- **Plan 3 — PWA and deploy:** manifest, service worker, icons, iOS meta, GitHub Actions → Pages.
