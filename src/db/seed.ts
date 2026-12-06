import type { ExerciseKind, Muscle, ProgressionType } from '../domain/types';
import { toISODate } from '../domain/week';
import type { AppSettings, Exercise, SessionTemplate, TemplateItem } from './schema';

const ex = (
  id: string,
  name: string,
  muscles: Muscle[],
  kind: ExerciseKind,
  increment: number,
  progression: ProgressionType = 'double',
): Exercise => ({ id, name, muscles, kind, increment, progression, archived: false });

export const seedExercises: Exercise[] = [
  // Push
  ex('bench', 'Bench press', ['chest', 'triceps'], 'barbell', 2.5, 'fixed'),
  ex('ohp', 'Overhead press', ['shoulders', 'triceps'], 'barbell', 1.25),
  ex('incline-db', 'Incline DB press', ['chest', 'shoulders'], 'dumbbell', 2),
  ex('lateral', 'Lateral raise', ['shoulders'], 'dumbbell', 1),
  ex('pushdown', 'Pushdown', ['triceps'], 'cable', 2.5),
  ex('cable-fly', 'Cable fly', ['chest'], 'cable', 2.5),
  ex('incline-bench', 'Incline bench', ['chest', 'shoulders', 'triceps'], 'barbell', 2.5),
  ex('dips', 'Dips', ['chest', 'triceps'], 'bodyweight-loaded', 1.25),
  ex('seated-db-press', 'Seated DB press', ['shoulders', 'triceps'], 'dumbbell', 2),
  ex('cable-lateral', 'Cable lateral', ['shoulders'], 'cable', 1.25),
  ex('skull', 'Skull crushers', ['triceps'], 'barbell', 1.25),
  ex('rope-pushdown', 'Rope pushdown', ['triceps'], 'cable', 2.5),
  // Pull
  ex('pullup', 'Weighted pull-up', ['back', 'biceps'], 'bodyweight-loaded', 1.25),
  ex('row', 'Barbell row', ['back'], 'barbell', 2.5),
  ex('face-pull', 'Face pull', ['rear-delts'], 'cable', 2.5),
  ex('ez-curl', 'EZ curl', ['biceps'], 'barbell', 1.25),
  ex('hammer', 'Hammer curl', ['biceps'], 'dumbbell', 2),
  ex('straight-arm', 'Straight-arm pulldown', ['back'], 'cable', 2.5),
  ex('pulldown', 'Lat pulldown', ['back', 'biceps'], 'cable', 2.5),
  ex('cs-row', 'Chest-supported row', ['back'], 'machine', 2.5),
  ex('rear-fly', 'Rear delt fly', ['rear-delts'], 'dumbbell', 1),
  ex('incline-curl', 'Incline DB curl', ['biceps'], 'dumbbell', 1),
  ex('cable-curl', 'Cable curl', ['biceps'], 'cable', 2.5),
  // Legs + core
  ex('squat', 'Squat', ['quads', 'glutes'], 'barbell', 2.5, 'fixed'),
  ex('rdl', 'Romanian deadlift', ['hamstrings', 'glutes'], 'barbell', 2.5),
  ex('leg-curl', 'Leg curl', ['hamstrings'], 'machine', 2.5),
  ex('calf', 'Calf raise', ['calves'], 'machine', 2.5),
  ex('cable-crunch', 'Cable crunch', ['abs'], 'cable', 2.5),
];

const it = (exerciseId: string, sets: number, repMin: number, repMax: number, restSec: number, group?: string): TemplateItem =>
  group ? { exerciseId, sets, repMin, repMax, restSec, group } : { exerciseId, sets, repMin, repMax, restSec };

export const seedTemplates: SessionTemplate[] = [
  {
    id: 'push1', name: 'Push 1', legDay: false,
    items: [
      it('bench', 4, 5, 5, 180),
      it('ohp', 3, 6, 8, 150),
      it('incline-db', 3, 8, 10, 75, 'A'),
      it('lateral', 3, 12, 15, 75, 'A'),
      it('pushdown', 3, 10, 12, 60, 'B'),
      it('cable-fly', 2, 12, 15, 60, 'B'),
    ],
  },
  {
    id: 'pull1', name: 'Pull 1', legDay: false,
    items: [
      it('pullup', 4, 6, 8, 150),
      it('row', 3, 6, 8, 120),
      it('face-pull', 3, 12, 15, 60, 'A'),
      it('ez-curl', 3, 8, 10, 60, 'A'),
      it('hammer', 2, 10, 12, 60, 'B'),
      it('straight-arm', 2, 12, 15, 60, 'B'),
    ],
  },
  {
    id: 'legs', name: 'Legs', legDay: true,
    items: [
      it('squat', 4, 5, 5, 180),
      it('rdl', 3, 6, 8, 150),
      it('leg-curl', 3, 10, 12, 60, 'A'),
      it('calf', 3, 10, 15, 60, 'A'),
      it('cable-crunch', 3, 10, 15, 60),
    ],
  },
  {
    id: 'push2', name: 'Push 2', legDay: false,
    items: [
      it('incline-bench', 3, 6, 8, 150),
      it('dips', 3, 8, 10, 120),
      it('seated-db-press', 3, 8, 10, 75, 'A'),
      it('cable-lateral', 3, 15, 20, 75, 'A'),
      it('skull', 3, 8, 10, 60, 'B'),
      it('rope-pushdown', 2, 12, 15, 60, 'B'),
    ],
  },
  {
    id: 'pull2', name: 'Pull 2', legDay: false,
    items: [
      it('pulldown', 4, 8, 10, 120),
      it('cs-row', 3, 8, 10, 120),
      it('rear-fly', 3, 12, 15, 60, 'A'),
      it('incline-curl', 3, 10, 12, 60, 'A'),
      it('cable-curl', 2, 12, 15, 60, 'B'),
      it('cable-crunch', 3, 10, 15, 60, 'B'),
    ],
  },
];

export function seedSettings(now = new Date()): AppSettings {
  return {
    id: 'main',
    queue: { order: ['push1', 'pull1', 'legs', 'push2', 'pull2'], pointer: 0 },
    phase: 'maintain',
    phaseStart: toISODate(now),
    z2MinutesPerWeek: 360,
    keyRidesPerWeek: 1,
    minHoursAfterLegs: 48,
    proteinGPerKg: 2.0,
    fatGPerKg: 0.7,
    onboarded: false,
    defaultUnit: 'kg',
  };
}
