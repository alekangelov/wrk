import { advance, completed, setNext } from '../domain/queue';
import type { Phase } from '../domain/types';
import { convert, convertIncrement, roundLoad, type Unit } from '../domain/units';
import { toISODate } from '../domain/week';
import { isFinished, targetsFor, unitOf } from './derive';
import type { AppSettings, DayLog, Exercise, Ride, SessionTemplate, Workout, WrkDB } from './schema';
import { seedExercises, seedSettings, seedTemplates } from './seed';

const uid = () => crypto.randomUUID();

export interface OnboardingInput {
  unit: Unit;
  bodyweight?: number; // in `unit`
  phase: Phase;
  /** exerciseId → starting working weight in `unit` */
  baselines: Record<string, number | undefined>;
  z2MinutesPerWeek: number;
  keyRidesPerWeek: number;
}

export type Repo = ReturnType<typeof makeRepo>;

export function makeRepo(db: WrkDB) {
  async function ensureSeeded(): Promise<void> {
    if (await db.settings.get('main')) return;
    await db.transaction('rw', db.exercises, db.templates, db.settings, async () => {
      await db.exercises.bulkPut(seedExercises);
      await db.templates.bulkPut(seedTemplates);
      await db.settings.put(seedSettings());
    });
  }

  async function settings(): Promise<AppSettings> {
    const s = await db.settings.get('main');
    if (!s) throw new Error('Settings missing');
    return s;
  }

  async function updateSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<void> {
    await db.settings.update('main', patch);
  }

  async function activeWorkout(): Promise<Workout | undefined> {
    return db.workouts.filter((w) => !isFinished(w)).first();
  }

  async function latestBodyweight(): Promise<number | undefined> {
    const days = await db.days.orderBy('date').reverse().toArray();
    return days.find((d) => d.weightKg !== undefined)?.weightKg;
  }

  async function startWorkout(templateId: string, now = Date.now()): Promise<string> {
    const active = await activeWorkout();
    if (active) return active.id;
    const t = await db.templates.get(templateId);
    if (!t) throw new Error(`Unknown session ${templateId}`);
    const s = await settings();
    const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const history = await db.workouts.toArray();
    const bw = await latestBodyweight();

    const targets = targetsFor(t.items, exercises, history, s.phase === 'cut');
    const items = t.items.map((item, i) => {
      const target = targets[i] ?? { weightKg: 0, reps: item.repMin };
      return {
        ...item,
        unit: unitOf(exercises.get(item.exerciseId)),
        log: Array.from({ length: item.sets }, () => ({ weightKg: target.weightKg, reps: target.reps, done: false })),
      };
    });

    const id = uid();
    const w: Workout = { id, templateId, name: t.name, legDay: t.legDay, startedAt: now, items };
    if (bw !== undefined) w.bodyweightKg = bw;
    await db.workouts.add(w);
    return id;
  }

  async function updateWorkout(id: string, fn: (w: Workout) => void): Promise<void> {
    await db.transaction('rw', db.workouts, async () => {
      const w = await db.workouts.get(id);
      if (!w) return;
      const copy = structuredClone(w);
      fn(copy);
      await db.workouts.put(copy);
    });
  }

  async function finishWorkout(id: string, now = Date.now()): Promise<void> {
    await db.transaction('rw', db.workouts, db.settings, async () => {
      const w = await db.workouts.get(id);
      if (!w) return;
      await db.workouts.put({ ...w, endedAt: now });
      const s = await settings();
      await db.settings.put({ ...s, queue: completed(s.queue, w.templateId) });
    });
  }

  async function discardWorkout(id: string): Promise<void> {
    await db.workouts.delete(id);
  }

  async function deleteWorkout(id: string): Promise<void> {
    await db.workouts.delete(id);
  }

  async function skipNext(): Promise<void> {
    const s = await settings();
    await db.settings.put({ ...s, queue: advance(s.queue) });
  }

  async function setNextSession(templateId: string): Promise<void> {
    const s = await settings();
    await db.settings.put({ ...s, queue: setNext(s.queue, templateId) });
  }

  async function logRide(r: Omit<Ride, 'id'>): Promise<string> {
    const id = uid();
    await db.rides.add({ ...r, id });
    return id;
  }

  async function deleteRide(id: string): Promise<void> {
    await db.rides.delete(id);
  }

  async function upsertDay(date: string, patch: Partial<Omit<DayLog, 'date'>>): Promise<void> {
    await db.transaction('rw', db.days, async () => {
      const cur: DayLog = (await db.days.get(date)) ?? { date };
      const next: DayLog = { ...cur, ...patch };
      for (const k of ['weightKg', 'kcal', 'proteinG'] as const) {
        if (next[k] === undefined || Number.isNaN(next[k])) delete next[k];
      }
      await db.days.put(next);
    });
  }

  async function saveTemplate(t: SessionTemplate): Promise<void> {
    await db.templates.put(t);
  }

  async function createTemplate(name: string): Promise<string> {
    const id = uid();
    await db.templates.add({ id, name, legDay: false, items: [] });
    return id;
  }

  async function duplicateTemplate(id: string): Promise<string | undefined> {
    const t = await db.templates.get(id);
    if (!t) return undefined;
    const copy = { ...structuredClone(t), id: uid(), name: `${t.name} copy` };
    await db.templates.add(copy);
    return copy.id;
  }

  /** Returns false (and deletes nothing) if the session is still in the queue. */
  async function deleteTemplate(id: string): Promise<boolean> {
    const s = await settings();
    if (s.queue.order.includes(id)) return false;
    await db.templates.delete(id);
    return true;
  }

  async function saveExercise(e: Exercise): Promise<void> {
    await db.exercises.put(e);
  }

  /** Switch an exercise's unit: converts its increment and any unfinished workout's logged weights. */
  async function setExerciseUnit(exerciseId: string, unit: Unit): Promise<void> {
    await db.transaction('rw', db.exercises, db.workouts, async () => {
      const e = await db.exercises.get(exerciseId);
      if (!e) return;
      const from = unitOf(e);
      if (from === unit) return;
      const next = { ...e, unit, increment: convertIncrement(e.increment, from, unit) };
      if (e.baseline !== undefined) next.baseline = roundLoad(convert(e.baseline, from, unit), unit);
      await db.exercises.put(next);
      const active = await db.workouts.filter((w) => !isFinished(w)).toArray();
      for (const w of active) {
        const copy = structuredClone(w);
        for (const item of copy.items) {
          if (item.exerciseId !== exerciseId) continue;
          const itemFrom = item.unit ?? 'kg';
          for (const s of item.log) s.weightKg = roundLoad(convert(s.weightKg, itemFrom, unit), unit);
          item.unit = unit;
        }
        await db.workouts.put(copy);
      }
    });
  }

  async function createExercise(name: string): Promise<string> {
    const id = uid();
    const unit = (await settings()).defaultUnit ?? 'kg';
    await db.exercises.add({ id, name, muscles: [], kind: 'barbell', increment: unit === 'lb' ? 5 : 2.5, progression: 'double', archived: false, unit });
    return id;
  }

  /** Whether first-run setup should show. */
  async function needsOnboarding(): Promise<boolean> {
    const s = await settings();
    if (s.onboarded !== undefined) return !s.onboarded;
    const [w, d, r] = await Promise.all([db.workouts.count(), db.days.count(), db.rides.count()]);
    return w + d + r === 0;
  }

  async function completeOnboarding(input: OnboardingInput, now = new Date()): Promise<void> {
    for (const e of await db.exercises.toArray()) {
      if (unitOf(e) !== input.unit) await setExerciseUnit(e.id, input.unit);
    }
    await db.transaction('rw', db.exercises, db.days, db.settings, async () => {
      for (const [id, weight] of Object.entries(input.baselines)) {
        if (weight && weight > 0) await db.exercises.update(id, { baseline: weight });
      }
      if (input.bodyweight && input.bodyweight > 0) {
        const kg = Number(convert(input.bodyweight, input.unit, 'kg').toFixed(2));
        const today = toISODate(now);
        const cur = (await db.days.get(today)) ?? { date: today };
        await db.days.put({ ...cur, weightKg: kg });
      }
      const s = await settings();
      await db.settings.put({
        ...s,
        phase: input.phase,
        phaseStart: toISODate(now),
        z2MinutesPerWeek: input.z2MinutesPerWeek,
        keyRidesPerWeek: input.keyRidesPerWeek,
        defaultUnit: input.unit,
        onboarded: true,
      });
    });
  }

  async function wipe(): Promise<void> {
    await db.transaction('rw', [db.exercises, db.templates, db.workouts, db.rides, db.days, db.settings], async () => {
      await Promise.all([db.exercises, db.templates, db.workouts, db.rides, db.days, db.settings].map((t) => t.clear()));
    });
    await ensureSeeded();
  }

  return {
    db,
    ensureSeeded, settings, updateSettings,
    activeWorkout, startWorkout, updateWorkout, finishWorkout, discardWorkout, deleteWorkout,
    skipNext, setNextSession,
    logRide, deleteRide, upsertDay,
    saveTemplate, createTemplate, duplicateTemplate, deleteTemplate,
    saveExercise, createExercise, setExerciseUnit,
    needsOnboarding, completeOnboarding,
    wipe,
  };
}
