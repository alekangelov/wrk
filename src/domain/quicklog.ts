import type { RideType } from './types';
import { convert, type Unit } from './units';

/** What a `#/add?…` deep link asks to log. */
export interface QuickLog {
  date: string; // YYYY-MM-DD
  weightKg?: number;
  /** Added to the day's total. */
  kcal?: number;
  /** Added to the day's total. */
  proteinG?: number;
  ride?: { minutes: number; type: RideType };
}

export interface QuickLogParse {
  log: QuickLog;
  errors: string[];
  /** True when at least one thing will be written. */
  any: boolean;
}

export const RIDE_TYPES: RideType[] = ['z2', 'easy', 'tempo', 'vo2', 'other'];

const NUM = /^\s*(\d+(?:[.,]\d+)?)\s*([a-z]*)\s*$/i;

/**
 * Lenient number: accepts "81.2", "81,2" (comma locales), "81.2 kg", "650kcal".
 * Returns the number and any trailing unit word.
 */
function num(raw: string | null): { v: number; suffix: string } | undefined {
  if (raw === null) return undefined;
  const m = raw.match(NUM);
  if (!m) return undefined;
  return { v: Number(m[1]!.replace(',', '.')), suffix: (m[2] ?? '').toLowerCase() };
}

/** "isn't a number" when it doesn't parse, "is out of range" when it does but is implausible. */
const bad = (label: string, raw: string | null, parsed: unknown) => `${label} "${raw}" ${parsed ? 'is out of range' : "isn't a number"}`;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function validDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  return dt.getFullYear() === y && dt.getMonth() === m! - 1 && dt.getDate() === d;
}

/** The query part of a location hash: "#/add?weight=81" → "weight=81". */
export function hashQuery(hash: string): string {
  const i = hash.indexOf('?');
  return i < 0 ? '' : hash.slice(i + 1);
}

/** Parses and validates a deep-link query. Invalid fields are reported and skipped; valid ones still apply. */
export function parseQuickLog(query: string, today: string): QuickLogParse {
  const q = new URLSearchParams(query);
  const errors: string[] = [];
  let date = today;
  const rawDate = q.get('date');
  if (rawDate !== null && rawDate !== '') {
    if (!validDate(rawDate)) errors.push(`Date "${rawDate}" isn't YYYY-MM-DD`);
    else if (rawDate > today) errors.push(`Date ${rawDate} is in the future`);
    else date = rawDate;
  }
  const log: QuickLog = { date };
  // Never log anything to the wrong day.
  if (errors.length) return { log, errors, any: false };

  if (q.has('weight')) {
    const w = num(q.get('weight'));
    const unitParam = (q.get('unit') ?? '').toLowerCase();
    const unit: Unit = unitParam === 'lb' || unitParam === 'lbs' || w?.suffix === 'lb' || w?.suffix === 'lbs' ? 'lb' : 'kg';
    const kg = w ? Number(convert(w.v, unit, 'kg').toFixed(2)) : NaN;
    if (!(kg >= 25 && kg <= 350)) errors.push(bad('Weight', q.get('weight'), w));
    else log.weightKg = kg;
  }

  if (q.has('kcal')) {
    const k = num(q.get('kcal'));
    if (!k || !(k.v > 0 && k.v <= 10000)) errors.push(bad('Calories', q.get('kcal'), k));
    else log.kcal = Math.round(k.v);
  }

  if (q.has('protein')) {
    const p = num(q.get('protein'));
    if (!p || !(p.v > 0 && p.v <= 1000)) errors.push(bad('Protein', q.get('protein'), p));
    else log.proteinG = Math.round(p.v);
  }

  if (q.has('ride')) {
    const r = num(q.get('ride'));
    const type = (q.get('type') || 'z2').toLowerCase() as RideType;
    if (!RIDE_TYPES.includes(type)) errors.push(`Ride type "${q.get('type')}" — use ${RIDE_TYPES.join(', ')}`);
    else if (!r || !(r.v >= 1 && r.v <= 1440)) errors.push(bad('Ride minutes', q.get('ride'), r));
    else log.ride = { minutes: Math.round(r.v), type };
  }

  const any = log.weightKg !== undefined || log.kcal !== undefined || log.proteinG !== undefined || log.ride !== undefined;
  return { log, errors, any };
}

const RIDE_LABEL: Record<RideType, string> = { z2: 'Z2', easy: 'easy', tempo: 'tempo', vo2: 'VO2', other: 'other' };

/** Human summary parts, e.g. ["weight 81.2 kg", "ride Z2 75 min"]. */
export function describeQuickLog(log: QuickLog): string[] {
  const out: string[] = [];
  if (log.weightKg !== undefined) out.push(`weight ${log.weightKg} kg`);
  if (log.kcal !== undefined) out.push(`+${log.kcal} kcal`);
  if (log.proteinG !== undefined) out.push(`+${log.proteinG} g protein`);
  if (log.ride) out.push(`ride ${RIDE_LABEL[log.ride.type]} ${log.ride.minutes} min`);
  return out;
}
