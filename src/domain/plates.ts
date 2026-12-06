import type { Unit } from './units';

/** Standard Olympic bar weight per unit. */
export const BAR: Record<Unit, number> = { kg: 20, lb: 45 };

/** Plates assumed available (any number of pairs), heaviest first. */
export const PLATES: Record<Unit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

export interface PlateLoad {
  /** Plates on each side, heaviest first. */
  perSide: number[];
  /** Total weight (both sides) that couldn't be loaded with the available plates. */
  leftover: number;
  /** Requested weight is lighter than the bar. */
  belowBar: boolean;
}

// Work in thousandths so 1.25 / 2 etc. stay exact.
const milli = (x: number) => Math.round(x * 1000);

/** Greedy plates-per-side for a barbell `total`. Rounds down: anything not loadable is reported as `leftover`. */
export function platesFor(total: number, unit: Unit, bar = BAR[unit], plates = PLATES[unit]): PlateLoad {
  if (milli(total) < milli(bar)) return { perSide: [], leftover: 0, belowBar: true };
  const sorted = [...plates].filter((p) => p > 0).sort((a, b) => b - a);
  let side = (milli(total) - milli(bar)) / 2;
  const perSide: number[] = [];
  for (const p of sorted) {
    const m = milli(p);
    while (side >= m) {
      perSide.push(p);
      side -= m;
    }
  }
  return { perSide, leftover: Number(((side * 2) / 1000).toFixed(2)), belowBar: false };
}

/** "20 + 10 + 1.25 / side", "Bar only"; empty string below the bar. */
export function formatPlates(load: PlateLoad, unit: Unit): string {
  if (load.belowBar) return '';
  const base = load.perSide.length === 0 ? 'Bar only' : `${load.perSide.join(' + ')} / side`;
  return load.leftover > 0 ? `${base} · ${load.leftover} ${unit} not loadable` : base;
}
