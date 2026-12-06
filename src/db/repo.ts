import { advance, completed, setNext } from '../domain/queue';
import type { QuickLog } from '../domain/quicklog';
import type { Phase } from '../domain/types';
import { convert, convertIncrement, roundLoad, type Unit } from '../domain/units';
import { toISODate } from '../domain/week';
import { isFinished, targetsFor, unitOf } from './derive';
import type { AppSettings, DayLog, Exercise, Goals, LiftGoal, Ride, SavedMeal, SessionTemplate, Workout, WrkDB } from './schema';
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

  /**
   * Swap one item of a workout to another exercise, for this workout only (template untouched).
   * Takes the new exercise's unit and re-prefills every set from its target; keeps the set count.
   */
  async function swapExercise(workoutId: string, itemIndex: number, exerciseId: string): Promise<void> {
    await db.transaction('rw', db.workouts, db.exercises, db.settings, async () => {
      const w = await db.workouts.get(workoutId);
      const e = await db.exercises.get(exerciseId);
      const item = w?.items[itemIndex];
      if (!w || !e || !item || item.exerciseId === exerciseId) return;
      const s = await settings();
      const history = (await db.workouts.toArray()).filter((x) => x.id !== workoutId);
      const [target] = targetsFor([{ ...item, exerciseId }], new Map([[e.id, e]]), history, s.phase === 'cut');
      const copy = structuredClone(w);
      const next = copy.items[itemIndex]!;
      next.exerciseId = exerciseId;
      next.unit = unitOf(e);
      next.log = Array.from({ length: Math.max(1, item.log.length) }, () => ({
        weightKg: target?.weightKg ?? 0,
        reps: target?.reps ?? item.repMin,
        done: false,
      }));
      await db.workouts.put(copy);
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

  /** Deep-link logging: weight replaces the day's value, kcal/protein add to it, a ride is appended. One transaction. */
  async function quickLog(log: QuickLog): Promise<void> {
    await db.transaction('rw', db.days, db.rides, async () => {
      if (log.weightKg !== undefined || log.kcal !== undefined || log.proteinG !== undefined) {
        const next: DayLog = { ...((await db.days.get(log.date)) ?? { date: log.date }) };
        if (log.weightKg !== undefined) next.weightKg = log.weightKg;
        if (log.kcal !== undefined) next.kcal = (next.kcal ?? 0) + log.kcal;
        if (log.proteinG !== undefined) next.proteinG = (next.proteinG ?? 0) + log.proteinG;
        await db.days.put(next);
      }
      if (log.ride) await db.rides.add({ id: uid(), date: log.date, type: log.ride.type, minutes: log.ride.minutes });
    });
  }

  /** Read-modify-write on settings.goals so quick successive edits never overwrite each other. */
  async function editGoals(fn: (g: Goals) => void): Promise<void> {
    await db.transaction('rw', db.settings, async () => {
      const s = await settings();
      const g: Goals = structuredClone(s.goals ?? { lifts: [] });
      fn(g);
      if (!g.weight) delete g.weight;
      await db.settings.put({ ...s, goals: g });
    });
  }

  async function addLiftGoal(goal: Omit<LiftGoal, 'id'>): Promise<string> {
    const id = uid();
    await editGoals((g) => {
      g.lifts.push({ ...goal, id });
    });
    return id;
  }

  /** Records milestones as celebrated (union with those already recorded). */
  async function markCelebrated(ids: string[]): Promise<void> {
    await db.transaction('rw', db.settings, async () => {
      const s = await settings();
      const cur = s.celebrated ?? [];
      const next = [...new Set([...cur, ...ids])];
      if (s.celebrated !== undefined && next.length === cur.length) return;
      await db.settings.put({ ...s, celebrated: next });
    });
  }

  /* ---- saved meals (settings.meals; read-modify-write in one transaction) ---- */

  const cleanMeal = (m: Omit<SavedMeal, 'id'>): Omit<SavedMeal, 'id'> => ({
    name: m.name.trim() || 'Meal',
    kcal: Math.max(0, Math.round(Number.isFinite(m.kcal) ? m.kcal : 0)),
    proteinG: Math.max(0, Math.round(Number.isFinite(m.proteinG) ? m.proteinG : 0)),
  });

  async function editMeals(fn: (meals: SavedMeal[]) => void): Promise<void> {
    await db.transaction('rw', db.settings, async () => {
      const s = await settings();
      const meals = structuredClone(s.meals ?? []);
      fn(meals);
      await db.settings.put({ ...s, meals });
    });
  }

  async function addMeal(m: Omit<SavedMeal, 'id'>): Promise<string> {
    const id = uid();
    await editMeals((list) => {
      list.push({ id, ...cleanMeal(m) });
    });
    return id;
  }

  async function updateMeal(id: string, patch: Partial<Omit<SavedMeal, 'id'>>): Promise<void> {
    await editMeals((list) => {
      const i = list.findIndex((m) => m.id === id);
      if (i >= 0) list[i] = { id, ...cleanMeal({ ...list[i]!, ...patch }) };
    });
  }

  async function removeMeal(id: string): Promise<void> {
    await editMeals((list) => {
      const i = list.findIndex((m) => m.id === id);
      if (i >= 0) list.splice(i, 1);
    });
  }

  /** Moves a meal up (-1) or down (+1) in the list. */
  async function moveMeal(id: string, delta: -1 | 1): Promise<void> {
    await editMeals((list) => {
      const i = list.findIndex((m) => m.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j]!, list[i]!];
    });
  }

  /** Adds a saved meal's kcal and protein to the day in one write. */
  async function logMeal(date: string, id: string): Promise<SavedMeal | undefined> {
    const meal = (await settings()).meals?.find((m) => m.id === id);
    if (meal) await quickLog({ date, kcal: meal.kcal, proteinG: meal.proteinG });
    return meal;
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
        // Re-running setup without changing phase keeps the phase's start (and its week count).
        phaseStart: input.phase === s.phase ? s.phaseStart : toISODate(now),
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
    activeWorkout, startWorkout, updateWorkout, finishWorkout, discardWorkout, deleteWorkout, swapExercise,
    skipNext, setNextSession,
    logRide, deleteRide, upsertDay, quickLog,
    editGoals, addLiftGoal, markCelebrated,
    addMeal, updateMeal, removeMeal, moveMeal, logMeal,
    saveTemplate, createTemplate, duplicateTemplate, deleteTemplate,
    saveExercise, createExercise, setExerciseUnit,
    needsOnboarding, completeOnboarding,
    wipe,
  };
}
