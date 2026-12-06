import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from 'vitest';
import { makeRepo, type Repo } from './repo';
import { createDb } from './schema';

let repo: Repo;
let n = 0;

beforeEach(async () => {
  repo = makeRepo(createDb(`meals-${n++}`));
  await repo.ensureSeeded();
});

const names = async () => ((await repo.settings()).meals ?? []).map((m) => m.name);

describe('saved meals', () => {
  test('older installs have none', async () => {
    expect((await repo.settings()).meals).toBeUndefined();
  });

  test('add cleans input and keeps order', async () => {
    const id = await repo.addMeal({ name: '  Oats  ', kcal: 452.6, proteinG: 31.2 });
    await repo.addMeal({ name: '', kcal: -10, proteinG: Number.NaN });
    const meals = (await repo.settings()).meals!;
    expect(meals[0]).toEqual({ id, name: 'Oats', kcal: 453, proteinG: 31 });
    expect(meals[1]).toMatchObject({ name: 'Meal', kcal: 0, proteinG: 0 });
  });

  test('update patches one meal', async () => {
    const id = await repo.addMeal({ name: 'Oats', kcal: 450, proteinG: 30 });
    await repo.updateMeal(id, { kcal: 500 });
    await repo.updateMeal('missing', { kcal: 1 });
    expect((await repo.settings()).meals).toEqual([{ id, name: 'Oats', kcal: 500, proteinG: 30 }]);
  });

  test('remove and reorder', async () => {
    const a = await repo.addMeal({ name: 'A', kcal: 1, proteinG: 1 });
    const b = await repo.addMeal({ name: 'B', kcal: 1, proteinG: 1 });
    await repo.addMeal({ name: 'C', kcal: 1, proteinG: 1 });
    await repo.moveMeal(b, -1);
    expect(await names()).toEqual(['B', 'A', 'C']);
    await repo.moveMeal(b, -1); // already first: no-op
    expect(await names()).toEqual(['B', 'A', 'C']);
    await repo.moveMeal(a, 1);
    expect(await names()).toEqual(['B', 'C', 'A']);
    await repo.removeMeal(b);
    expect(await names()).toEqual(['C', 'A']);
  });

  test('concurrent edits do not overwrite each other', async () => {
    await Promise.all([1, 2, 3, 4].map((i) => repo.addMeal({ name: `M${i}`, kcal: i, proteinG: i })));
    expect(await names()).toHaveLength(4);
  });

  test('logMeal adds both kcal and protein to the day', async () => {
    const id = await repo.addMeal({ name: 'Shake', kcal: 250, proteinG: 40 });
    await repo.upsertDay('2026-12-06', { kcal: 1000, weightKg: 80 });
    const meal = await repo.logMeal('2026-12-06', id);
    expect(meal?.name).toBe('Shake');
    expect(await repo.db.days.get('2026-12-06')).toEqual({ date: '2026-12-06', kcal: 1250, proteinG: 40, weightKg: 80 });
    expect(await repo.logMeal('2026-12-06', 'missing')).toBeUndefined();
  });

  test('other settings survive meal edits', async () => {
    await repo.updateSettings({ keyRidesPerWeek: 2 });
    await repo.addMeal({ name: 'Oats', kcal: 450, proteinG: 30 });
    expect((await repo.settings()).keyRidesPerWeek).toBe(2);
  });
});
