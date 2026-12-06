import { Dexie, type EntityTable } from 'dexie';
import type { ExerciseKind, Muscle, Phase, ProgressionType, RideType } from '../domain/types';
import type { QueueState } from '../domain/queue';
import type { Unit } from '../domain/units';

export interface Exercise {
  id: string;
  name: string;
  muscles: Muscle[];
  kind: ExerciseKind;
  increment: number;
  progression: ProgressionType;
  archived: boolean;
  /** Unit weights are entered and shown in; increment is in this unit. Default kg. */
  unit?: Unit;
  /** Starting working weight (in `unit`, added load for loaded bodyweight) used until there is history. */
  baseline?: number;
}

export interface TemplateItem {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  group?: string; // superset letter, e.g. "A"
}

export interface SessionTemplate {
  id: string;
  name: string;
  legDay: boolean;
  items: TemplateItem[];
}

export interface WorkoutSet {
  weightKg: number;
  reps: number;
  done: boolean;
  at?: number;
  /** Reps in reserve after the set: 0 = failure, 1, 2, 3 = "3+". Undefined = not recorded. */
  rir?: number;
}

/** A template item copied into a workout, plus the sets actually logged. */
export interface WorkoutItem extends TemplateItem {
  log: WorkoutSet[];
  /** Unit the log weights are in. Default kg. */
  unit?: Unit;
}

export interface Workout {
  id: string;
  templateId: string;
  name: string;
  legDay: boolean;
  startedAt: number;
  endedAt?: number;
  bodyweightKg?: number;
  items: WorkoutItem[];
}

export interface Ride {
  id: string;
  date: string; // YYYY-MM-DD
  type: RideType;
  minutes: number;
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  weightKg?: number;
  kcal?: number;
  proteinG?: number;
}

/** Body-weight goal. Weights in kg like the rest of body weight. */
export interface WeightGoal {
  targetKg: number;
  /** Trend weight when the goal was set; progress is measured from here. */
  startKg?: number;
  startDate?: string; // YYYY-MM-DD
  date?: string; // optional target date, YYYY-MM-DD
}

/** Estimated-1RM goal for one exercise. */
export interface LiftGoal {
  id: string;
  exerciseId: string;
  /** Target e1RM in `unit` (the exercise's unit when the goal was set). */
  target: number;
  unit?: Unit;
  /** e1RM when the goal was set, in `unit`. */
  start?: number;
  startDate?: string;
  date?: string;
}

export interface Goals {
  weight?: WeightGoal;
  lifts: LiftGoal[];
}

export interface AppSettings {
  id: 'main';
  queue: QueueState;
  phase: Phase;
  phaseStart: string; // YYYY-MM-DD
  z2MinutesPerWeek: number;
  keyRidesPerWeek: number;
  minHoursAfterLegs: number;
  proteinGPerKg: number;
  fatGPerKg: number;
  lastBackupAt?: number;
  /** false = show first-run setup. undefined (older installs) = show only if there is no data. */
  onboarded?: boolean;
  defaultUnit?: Unit;
  /** Optional; older installs and backups have none. */
  goals?: Goals;
  /** Milestone ids whose unlock was already shown. undefined = not initialised yet (first run marks all unlocked). */
  celebrated?: string[];
  /** Saved meals for one-tap logging, in display order. Optional; older installs have none. */
  meals?: SavedMeal[];
}

/** A saved meal: tapping it adds both numbers to the day. */
export interface SavedMeal {
  id: string;
  name: string;
  kcal: number;
  proteinG: number;
}

export type WrkDB = Dexie & {
  exercises: EntityTable<Exercise, 'id'>;
  templates: EntityTable<SessionTemplate, 'id'>;
  workouts: EntityTable<Workout, 'id'>;
  rides: EntityTable<Ride, 'id'>;
  days: EntityTable<DayLog, 'date'>;
  settings: EntityTable<AppSettings, 'id'>;
};

export const TABLES = ['exercises', 'templates', 'workouts', 'rides', 'days', 'settings'] as const;
export const SCHEMA_VERSION = 1;

export function createDb(name = 'wrk'): WrkDB {
  const db = new Dexie(name) as WrkDB;
  db.version(SCHEMA_VERSION).stores({
    exercises: 'id, name',
    templates: 'id',
    workouts: 'id, startedAt, endedAt, templateId',
    rides: 'id, date',
    days: 'date',
    settings: 'id',
  });
  return db;
}
