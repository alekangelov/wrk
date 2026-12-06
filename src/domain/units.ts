export type Unit = 'kg' | 'lb';

export const LB_PER_KG = 2.20462;

/** Convert a weight between units (no rounding). */
export function convert(w: number, from: Unit, to: Unit): number {
  if (from === to) return w;
  return from === 'kg' ? w * LB_PER_KG : w / LB_PER_KG;
}

/** Round to a loadable step: 0.5 lb or 0.25 kg. */
export function roundLoad(w: number, unit: Unit): number {
  const step = unit === 'lb' ? 0.5 : 0.25;
  return Number((Math.round(w / step) * step).toFixed(2));
}

const KG_TO_LB_INC: Record<string, number> = { '1': 2.5, '1.25': 2.5, '2': 5, '2.5': 5, '5': 10 };
const LB_TO_KG_INC: Record<string, number> = { '2.5': 1.25, '5': 2.5, '10': 5 };

/** Map a weight increment to a sensible step in the other unit. */
export function convertIncrement(inc: number, from: Unit, to: Unit): number {
  if (from === to) return inc;
  if (from === 'kg') return KG_TO_LB_INC[String(inc)] ?? Math.max(2.5, Math.round((inc * LB_PER_KG) / 2.5) * 2.5);
  return LB_TO_KG_INC[String(inc)] ?? Math.max(0.5, Math.round(inc / LB_PER_KG / 0.25) * 0.25);
}
