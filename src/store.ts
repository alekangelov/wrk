import { useLiveQuery } from 'dexie-react-hooks';
import { makeRepo } from './db/repo';
import { createDb } from './db/schema';

export const db = createDb();
export const repo = makeRepo(db);

export const useSettings = () => useLiveQuery(() => db.settings.get('main'));
export const useTemplates = () => useLiveQuery(() => db.templates.toArray());
export const useExercises = () => useLiveQuery(() => db.exercises.toArray());
export const useWorkouts = () => useLiveQuery(() => db.workouts.orderBy('startedAt').toArray());
export const useRides = () => useLiveQuery(() => db.rides.orderBy('date').toArray());
export const useDays = () => useLiveQuery(() => db.days.orderBy('date').toArray());
