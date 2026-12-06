import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import { exportData, importData, parseBackup } from './backup';
import { estMinutes, exposuresFor, lastKeyType, lastLegsAt, supersetLabels } from './derive';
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
