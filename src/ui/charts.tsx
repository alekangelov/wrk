import type { ReactNode } from 'react';
import { useCountUp } from './kit';

interface Pt {
  x: number;
  y: number;
}

const W = 320;

/** `minSpan` keeps a flat or near-flat series from getting duplicate axis labels. */
function niceRange(ys: number[], minSpan = 0): [number, number] {
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (max - min < minSpan) {
    const mid = (min + max) / 2;
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
  }
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.15;
  return [min - pad, max + pad];
}

/** Simple line chart. `dots` draws raw points behind the line (e.g. daily weigh-ins vs trend). */
export function LineChart(props: {
  line: Pt[];
  dots?: Pt[];
  height?: number;
  label: string;
  leftLabel?: string;
  rightLabel?: string;
  format?: (v: number) => string;
}) {
  const h = props.height ?? 120;
  const all = [...props.line, ...(props.dots ?? [])];
  if (props.line.length === 0) return null;
  const xs = all.map((p) => p.x);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = niceRange(all.map((p) => p.y), 2);
  const fmt = props.format ?? ((v: number) => v.toFixed(0));
  const px = (x: number) => (x1 === x0 ? W / 2 : ((x - x0) / (x1 - x0)) * W);
  const py = (y: number) => h - ((y - y0) / (y1 - y0)) * h;
  const d = props.line.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(' ');
  const last = props.line.at(-1)!;
  const ticks = [y1, (y0 + y1) / 2, y0];

  return (
    <svg className="chart" viewBox={`-4 -8 ${W + 44} ${h + 34}`} width="100%" role="img" aria-label={props.label}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={0} x2={W} y1={py(t)} y2={py(t)} stroke="var(--line)" />
          <text x={W + 8} y={py(t) + 4}>{fmt(t)}</text>
        </g>
      ))}
      {props.dots?.map((p, i) => <circle key={i} cx={px(p.x)} cy={py(p.y)} r={2} fill="var(--muted)" opacity={0.6} />)}
      {props.line.length > 1 && <path className="draw" pathLength={1} d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      <circle cx={px(last.x)} cy={py(last.y)} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
      {props.leftLabel && <text x={0} y={h + 20}>{props.leftLabel}</text>}
      {props.rightLabel && <text x={W} y={h + 20} textAnchor="end">{props.rightLabel}</text>}
    </svg>
  );
}

/**
 * Daily bars (left scale, unlabelled except target line) with a line on its own scale (labels on the right).
 * Used for calories eaten vs weight trend. x values are day timestamps.
 */
export function ComboChart(props: {
  days: number[]; // day timestamps, ascending, one per slot
  bars: (number | undefined)[];
  line: (number | undefined)[];
  barTarget?: number;
  label: string;
  lineFormat?: (v: number) => string;
  leftLabel?: string;
  rightLabel?: string;
  height?: number;
}) {
  const h = props.height ?? 130;
  const n = props.days.length;
  if (n === 0) return null;
  const slot = W / n;
  const bw = Math.max(2, slot - 2);
  const barVals = props.bars.filter((v): v is number => v !== undefined);
  const bMax = Math.max(1, props.barTarget ?? 0, ...barVals) * 1.15;
  const lineVals = props.line.filter((v): v is number => v !== undefined);
  const [l0, l1] = lineVals.length ? niceRange(lineVals, 2) : [0, 1];
  const ly = (v: number) => h - ((v - l0) / (l1 - l0)) * h;
  const cx = (i: number) => i * slot + slot / 2;
  const fmt = props.lineFormat ?? ((v: number) => v.toFixed(1));

  let d = '';
  props.line.forEach((v, i) => {
    if (v === undefined) return;
    d += `${d ? 'L' : 'M'}${cx(i).toFixed(1)} ${ly(v).toFixed(1)}`;
  });
  const ty = props.barTarget !== undefined ? h - (props.barTarget / bMax) * h : undefined;

  return (
    <svg className="chart" viewBox={`-4 -8 ${W + 44} ${h + 34}`} width="100%" role="img" aria-label={props.label}>
      {lineVals.length > 0 &&
        [l1, (l0 + l1) / 2, l0].map((t, i) => (
          <g key={i}>
            <line x1={0} x2={W} y1={ly(t)} y2={ly(t)} stroke="var(--line)" />
            <text x={W + 8} y={ly(t) + 4}>{fmt(t)}</text>
          </g>
        ))}
      {props.bars.map((v, i) =>
        v === undefined ? null : (
          <rect key={i} className="grow-up" style={{ animationDelay: `${i * 12}ms` }} x={i * slot + (slot - bw) / 2} y={h - (v / bMax) * h} width={bw} height={Math.max(1, (v / bMax) * h)} rx={2} fill="var(--surface3)" />
        ),
      )}
      {ty !== undefined && <line x1={0} x2={W} y1={ty} y2={ty} stroke="var(--muted)" strokeDasharray="4 4" />}
      {d && <path className="draw" pathLength={1} d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      {(() => {
        const i = props.line.findLastIndex((v) => v !== undefined);
        const v = props.line[i];
        return v === undefined ? null : <circle cx={cx(i)} cy={ly(v)} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />;
      })()}
      {props.leftLabel && <text x={0} y={h + 20}>{props.leftLabel}</text>}
      {props.rightLabel && <text x={W} y={h + 20} textAnchor="end">{props.rightLabel}</text>}
    </svg>
  );
}

/** Tiny trend line, no axes. */
export function Sparkline(props: { values: number[]; width?: number; height?: number; label: string }) {
  const w = props.width ?? 120;
  const h = props.height ?? 36;
  if (props.values.length < 2) return null;
  const [y0, y1] = niceRange(props.values);
  const pts = props.values.map((v, i) => [(i / (props.values.length - 1)) * w, h - ((v - y0) / (y1 - y0)) * h] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts.at(-1)!;
  return (
    <svg viewBox={`-3 -3 ${w + 6} ${h + 6}`} width="100%" height={h + 6} role="img" aria-label={props.label} preserveAspectRatio="none">
      <path className="draw" pathLength={1} d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r={3} fill="var(--accent)" />
    </svg>
  );
}

/** Progress ring, 0..1 (clamped). */
export function Ring(props: { value: number; size?: number; stroke?: number; label: string; children?: ReactNode }) {
  const size = props.size ?? 64;
  const sw = props.stroke ?? 7;
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const v = useCountUp(Math.max(0, Math.min(1, props.value)), 900);
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={props.label} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface2)" strokeWidth={sw} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={sw} strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
        />
      </svg>
      {props.children && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>{props.children}</div>}
    </div>
  );
}

/** `slots` reserves room for that many bars (right-aligned), so a short history doesn't draw one huge bar. */
export function BarChart(props: { values: number[]; labels: string[]; target?: number; label: string; height?: number; annotations?: string[]; slots?: number }) {
  const h = props.height ?? 110;
  const max = Math.max(1, props.target ?? 0, ...props.values) * (props.annotations ? 1.3 : 1.1);
  const n = props.values.length;
  const slots = Math.max(n, props.slots ?? n, 1);
  const gap = 8;
  const bw = (W - gap * (slots - 1)) / slots;
  const x0 = (slots - n) * (bw + gap);
  const ty = props.target !== undefined ? h - (props.target / max) * h : undefined;
  return (
    <svg className="chart" viewBox={`0 -6 ${W} ${h + 26}`} width="100%" role="img" aria-label={props.label}>
      {props.values.map((v, i) => {
        const bh = (v / max) * h;
        return <rect key={i} className="grow-up" style={{ animationDelay: `${i * 40}ms` }} x={x0 + i * (bw + gap)} y={h - bh} width={bw} height={Math.max(bh, 1)} rx={4} fill={i === n - 1 ? 'var(--accent)' : 'var(--surface3)'} />;
      })}
      {ty !== undefined && <line x1={0} x2={W} y1={ty} y2={ty} stroke="var(--muted)" strokeDasharray="4 4" />}
      {props.labels.map((l, i) => (
        <text key={i} x={x0 + i * (bw + gap) + bw / 2} y={h + 18} textAnchor="middle">{l}</text>
      ))}
      {props.annotations?.map((a, i) => (
        <text key={`a${i}`} x={x0 + i * (bw + gap) + bw / 2} y={h - ((props.values[i] ?? 0) / max) * h - 6} textAnchor="middle" style={{ fill: 'var(--text)', fontWeight: 600, stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }}>
          {a}
        </text>
      ))}
    </svg>
  );
}
