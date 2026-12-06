import { buildPlan, totalSeconds } from './intervals';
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

/** Key-ride length = the interval timer plan for that type, so Today and the timer agree. */
const keyMinutes = (t: KeyRideType) => Math.round(totalSeconds(buildPlan(t).segments) / 60);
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
    return { kind: 'key', keyType: nextKey, minutes: keyMinutes(nextKey), reasons: ['Legs fresh'], warning };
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
