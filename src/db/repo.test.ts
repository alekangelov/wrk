import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import { exportData, importData, parseBackup } from './backup';
import { estMinutes, exposuresFor, lastKeyType, lastLegsAt, nextSet, supersetLabels } from './derive';
import { makeRepo, type Repo } from './repo';
import { createDb } from './schema';

let repo: Repo;
let n = 0;

beforeEach(async () => {
  repo = makeRepo(createDb(`test-${n++}`));
  await repo.ensureSeeded();
});

describe('seed', () => {
  test('seeds the program and queue once', async () => {
    await repo.ensureSeeded();
    expect(await repo.db.templates.count()).toBe(5);
    expect((await repo.settings()).queue.order).toEqual(['push1', 'pull1', 'legs', 'push2', 'pull2']);
  });
});

describe('workouts', () => {
  test('first workout pre-fills 0 kg at repMin', async () => {
    const id = await repo.startWorkout('push1');
    const w = await repo.db.workouts.get(id);
    expect(w?.items[0]?.log).toHaveLength(4);
    expect(w?.items[0]?.log[0]).toEqual({ weightKg: 0, reps: 5, done: false });
  });

  test('starting while one is active returns the active one', async () => {
    const a = await repo.startWorkout('push1');
    expect(await repo.startWorkout('legs')).toBe(a);
  });

  test('finishing advances the queue and the next workout progresses', async () => {
    const id = await repo.startWorkout('push1', 1_000);
    await repo.updateWorkout(id, (w) => {
      for (const s of w.items[0]!.log) Object.assign(s, { weightKg: 80, reps: 5, done: true });
    });
    await repo.finishWorkout(id, 2_000);
    expect((await repo.settings()).queue.pointer).toBe(1);

    await repo.setNextSession('push1');
    const id2 = await repo.startWorkout('push1', 3_000);
    const w2 = await repo.db.workouts.get(id2);
    expect(w2?.items[0]?.log[0]).toMatchObject({ weightKg: 82.5, reps: 5 });
  });

  test('cut mode holds the load', async () => {
    await repo.updateSettings({ phase: 'cut' });
    const id = await repo.startWorkout('push1', 1_000);
    await repo.updateWorkout(id, (w) => {
      for (const s of w.items[0]!.log) Object.assign(s, { weightKg: 80, reps: 5, done: true });
    });
    await repo.finishWorkout(id, 2_000);
    await repo.setNextSession('push1');
    const w2 = await repo.db.workouts.get(await repo.startWorkout('push1', 3_000));
    expect(w2?.items[0]?.log[0]?.weightKg).toBe(80);
  });

  test('switching to lb converts increment, active log and history-based targets', async () => {
    const id = await repo.startWorkout('push1', 1_000);
    await repo.updateWorkout(id, (w) => {
      for (const s of w.items[0]!.log) Object.assign(s, { weightKg: 100, reps: 5, done: true });
    });
    await repo.setExerciseUnit('bench', 'lb');
    const w = await repo.db.workouts.get(id);
    expect(w?.items[0]?.unit).toBe('lb');
    expect(w?.items[0]?.log[0]?.weightKg).toBe(220.5);
    expect((await repo.db.exercises.get('bench'))?.increment).toBe(5);

    await repo.finishWorkout(id, 2_000);
    await repo.setNextSession('push1');
    const w2 = await repo.db.workouts.get(await repo.startWorkout('push1', 3_000));
    expect(w2?.items[0]).toMatchObject({ unit: 'lb' });
    expect(w2?.items[0]?.log[0]?.weightKg).toBe(225); // 220.5 + 5, snapped to the 5 lb step
  });

  test('swapExercise changes only this workout item and re-prefills from history', async () => {
    const prev = await repo.startWorkout('push2', 1_000);
    await repo.updateWorkout(prev, (w) => {
      for (const s of w.items[0]!.log) Object.assign(s, { weightKg: 80, reps: 6, done: true }); // incline-bench
    });
    await repo.finishWorkout(prev, 2_000);
    await repo.setExerciseUnit('incline-bench', 'lb');

    const id = await repo.startWorkout('push1', 3_000);
    await repo.updateWorkout(id, (w) => {
      w.items[0]!.log[0]!.done = true;
      w.items[0]!.log.push({ weightKg: 0, reps: 5, done: false }); // 5 sets now
    });
    await repo.swapExercise(id, 0, 'incline-bench');

    const w = await repo.db.workouts.get(id);
    expect(w?.items[0]).toMatchObject({ exerciseId: 'incline-bench', unit: 'lb', sets: 4, repMin: 5 });
    expect(w?.items[0]?.log).toHaveLength(5);
    // Only 3 of this slot's 4 sets were done last time → hold at 80 kg = 176.5 lb, repMin.
    expect(w?.items[0]?.log.every((s) => !s.done && s.weightKg === 176.5 && s.reps === 5)).toBe(true);
    expect((await repo.db.templates.get('push1'))?.items[0]?.exerciseId).toBe('bench');
    expect(w?.items[1]?.exerciseId).toBe('ohp');
  });

  test('deleteTemplate refuses sessions in the queue', async () => {
    expect(await repo.deleteTemplate('push1')).toBe(false);
    const copy = await repo.duplicateTemplate('push1');
    expect(await repo.deleteTemplate(copy!)).toBe(true);
  });
});

describe('onboarding', () => {
  test('fresh install needs onboarding; completing it applies units, baselines, weight and targets', async () => {
    expect(await repo.needsOnboarding()).toBe(true);
    await repo.completeOnboarding(
      { unit: 'lb', bodyweight: 180, phase: 'cut', baselines: { bench: 185, pullup: 25 }, z2MinutesPerWeek: 300, keyRidesPerWeek: 2 },
      new Date(2026, 11, 6),
    );
    expect(await repo.needsOnboarding()).toBe(false);
    const s = await repo.settings();
    expect(s).toMatchObject({ phase: 'cut', phaseStart: '2026-12-06', z2MinutesPerWeek: 300, keyRidesPerWeek: 2, defaultUnit: 'lb' });
    expect((await repo.db.days.get('2026-12-06'))?.weightKg).toBe(81.65);
    expect(await repo.db.exercises.get('bench')).toMatchObject({ unit: 'lb', increment: 5, baseline: 185 });

    const w = await repo.db.workouts.get(await repo.startWorkout('push1'));
    expect(w?.items[0]).toMatchObject({ unit: 'lb' });
    expect(w?.items[0]?.log[0]).toMatchObject({ weightKg: 185, reps: 5 });
  });

  test('running setup again with the same phase keeps the phase start', async () => {
    const input = { unit: 'kg' as const, phase: 'cut' as const, baselines: {}, z2MinutesPerWeek: 300, keyRidesPerWeek: 1 };
    await repo.completeOnboarding(input, new Date(2026, 10, 1));
    await repo.updateSettings({ onboarded: false });
    await repo.completeOnboarding(input, new Date(2026, 11, 6));
    expect((await repo.settings()).phaseStart).toBe('2026-11-01');
    await repo.completeOnboarding({ ...input, phase: 'bulk' }, new Date(2026, 11, 6));
    expect((await repo.settings()).phaseStart).toBe('2026-12-06');
  });

  test('older installs with data skip onboarding', async () => {
    const s = await repo.settings();
    const { onboarded: _drop, ...rest } = s;
    await repo.db.settings.put(rest);
    await repo.upsertDay('2026-12-01', { weightKg: 80 });
    expect(await repo.needsOnboarding()).toBe(false);
  });

  test('switching unit converts the baseline', async () => {
    await repo.saveExercise({ ...(await repo.db.exercises.get('squat'))!, baseline: 100 });
    await repo.setExerciseUnit('squat', 'lb');
    expect((await repo.db.exercises.get('squat'))?.baseline).toBe(220.5);
  });
});

describe('days', () => {
  test('upsertDay merges and drops cleared values', async () => {
    await repo.upsertDay('2026-12-06', { weightKg: 81.4, kcal: 2400 });
    await repo.upsertDay('2026-12-06', { kcal: undefined, proteinG: 170 });
    expect(await repo.db.days.get('2026-12-06')).toEqual({ date: '2026-12-06', weightKg: 81.4, proteinG: 170 });
  });
});

describe('backup', () => {
  test('export → import round-trips all data', async () => {
    await repo.logRide({ date: '2026-12-06', type: 'z2', minutes: 60 });
    await repo.upsertDay('2026-12-06', { weightKg: 81 });
    const file = await exportData(repo.db);
    const other = makeRepo(createDb(`test-${n++}`));
    await importData(other.db, parseBackup(JSON.stringify(file)));
    expect(await other.db.rides.count()).toBe(1);
    expect(await other.db.templates.count()).toBe(5);
    expect((await other.db.days.get('2026-12-06'))?.weightKg).toBe(81);
  });

  test('parseBackup rejects junk', () => {
    expect(() => parseBackup('nope')).toThrow('Not a JSON file');
    expect(() => parseBackup('{"app":"other"}')).toThrow('Not a wrk backup');
    expect(() => parseBackup('{"app":"wrk","schema":1,"data":{}}')).toThrow('missing');
  });
});

describe('derive', () => {
  test('nextSet: first open set; supersets alternate', () => {
    const log = (done: number, total: number) => Array.from({ length: total }, (_, k) => ({ weightKg: 0, reps: 5, done: k < done }));
    expect(nextSet([{ log: log(1, 3) }, { log: log(0, 3) }])).toEqual({ item: 0, set: 1 });
    // A1 set 1 ticked → A2 set 1 is next, not A1 set 2.
    expect(nextSet([{ log: log(3, 3) }, { group: 'A', log: log(1, 3) }, { group: 'A', log: log(0, 3) }])).toEqual({ item: 2, set: 0 });
    expect(nextSet([{ group: 'A', log: log(1, 3) }, { group: 'A', log: log(1, 3) }])).toEqual({ item: 0, set: 1 });
    // A2 has fewer sets and is finished: A1 carries on.
    expect(nextSet([{ group: 'A', log: log(2, 3) }, { group: 'A', log: log(2, 2) }])).toEqual({ item: 0, set: 2 });
    expect(nextSet([{ log: log(2, 2) }])).toBeUndefined();
  });
  test('supersetLabels', () => {
    expect(supersetLabels([{}, { group: 'A' }, { group: 'A' }, { group: 'B' }])).toEqual(['', 'A1', 'A2', 'B1']);
  });

  test('lastKeyType defaults to vo2 and follows latest', () => {
    expect(lastKeyType([])).toBe('vo2');
    expect(lastKeyType([
      { id: '1', date: '2026-12-01', type: 'vo2', minutes: 60 },
      { id: '2', date: '2026-12-04', type: 'tempo', minutes: 60 },
    ])).toBe('tempo');
  });

  test('lastLegsAt and exposuresFor ignore unfinished workouts', () => {
    const base = { templateId: 'legs', name: 'Legs', legDay: true, items: [
      { exerciseId: 'squat', sets: 1, repMin: 5, repMax: 5, restSec: 180, log: [{ weightKg: 100, reps: 5, done: true }] },
    ] };
    const ws = [
      { ...base, id: 'a', startedAt: 1_000, endedAt: 2_000 },
      { ...base, id: 'b', startedAt: 5_000 },
    ];
    expect(lastLegsAt(ws)?.getTime()).toBe(2_000);
    expect(exposuresFor(ws, 'squat')).toHaveLength(1);
  });

  test('estMinutes counts superset rest once', () => {
    expect(estMinutes([
      { exerciseId: 'a', sets: 3, repMin: 8, repMax: 10, restSec: 120 },
      { exerciseId: 'b', sets: 3, repMin: 8, repMax: 10, restSec: 60, group: 'A' },
      { exerciseId: 'c', sets: 3, repMin: 8, repMax: 10, restSec: 60, group: 'A' },
    ])).toBe(15); // (9*45 + 360 + 180) / 60 = 15.75 → 15
  });
});

describe('quickLog (deep links)', () => {
  test('weight replaces, kcal and protein add up, rides append', async () => {
    await repo.upsertDay('2026-12-06', { weightKg: 82, kcal: 500, proteinG: 30 });
    await repo.quickLog({ date: '2026-12-06', weightKg: 81.2, kcal: 650, proteinG: 40, ride: { minutes: 75, type: 'z2' } });
    await repo.quickLog({ date: '2026-12-06', kcal: 100 });
    expect(await repo.db.days.get('2026-12-06')).toEqual({ date: '2026-12-06', weightKg: 81.2, kcal: 1250, proteinG: 70 });
    const rides = await repo.db.rides.toArray();
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({ date: '2026-12-06', type: 'z2', minutes: 75 });
  });

  test('ride only does not create a day', async () => {
    await repo.quickLog({ date: '2026-12-05', ride: { minutes: 40, type: 'easy' } });
    expect(await repo.db.days.count()).toBe(0);
  });
});

describe('goals', () => {
  test('edit, add and remove goals; survive backup round-trip', async () => {
    expect((await repo.settings()).goals).toBeUndefined();
    await repo.editGoals((g) => { g.weight = { targetKg: 78, startKg: 82, startDate: '2026-12-01' }; });
    const id = await repo.addLiftGoal({ exerciseId: 'bench', target: 120, unit: 'kg', start: 100 });
    await repo.addLiftGoal({ exerciseId: 'squat', target: 160, unit: 'kg' });
    await repo.editGoals((g) => { g.lifts = g.lifts.filter((l) => l.exerciseId !== 'squat'); });
    const goals = (await repo.settings()).goals;
    expect(goals?.weight?.targetKg).toBe(78);
    expect(goals?.lifts).toEqual([{ id, exerciseId: 'bench', target: 120, unit: 'kg', start: 100 }]);

    await repo.editGoals((g) => { delete g.weight; });
    expect((await repo.settings()).goals).toEqual({ lifts: goals?.lifts });

    const backup = parseBackup(JSON.stringify(await exportData(repo.db)));
    const other = makeRepo(createDb(`test-${n++}`));
    await importData(other.db, backup);
    expect((await other.settings()).goals?.lifts[0]?.target).toBe(120);
  });
});

describe('celebrated milestones', () => {
  test('starts unset; markCelebrated initialises and unions', async () => {
    expect((await repo.settings()).celebrated).toBeUndefined();
    await repo.markCelebrated([]);
    expect((await repo.settings()).celebrated).toEqual([]);
    await repo.markCelebrated(['a', 'b']);
    await repo.markCelebrated(['b', 'c']);
    expect((await repo.settings()).celebrated).toEqual(['a', 'b', 'c']);
  });
});
