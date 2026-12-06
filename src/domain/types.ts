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
  /** Reps in reserve: 0 = failure, 1, 2, 3 = "3+". Undefined = not recorded. */
  rir?: number;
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
