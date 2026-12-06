interface Pt {
  x: number;
  y: number;
}

const W = 320;

function niceRange(ys: number[]): [number, number] {
  let min = Math.min(...ys);
  let max = Math.max(...ys);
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
  const [y0, y1] = niceRange(all.map((p) => p.y));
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
      {props.line.length > 1 && <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      <circle cx={px(last.x)} cy={py(last.y)} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
      {props.leftLabel && <text x={0} y={h + 20}>{props.leftLabel}</text>}
      {props.rightLabel && <text x={W} y={h + 20} textAnchor="end">{props.rightLabel}</text>}
    </svg>
  );
}

export function BarChart(props: { values: number[]; labels: string[]; target?: number; label: string; height?: number }) {
  const h = props.height ?? 110;
  const max = Math.max(1, props.target ?? 0, ...props.values) * 1.1;
  const n = props.values.length;
  const gap = 8;
  const bw = (W - gap * (n - 1)) / n;
  const ty = props.target !== undefined ? h - (props.target / max) * h : undefined;
  return (
    <svg className="chart" viewBox={`0 -6 ${W} ${h + 26}`} width="100%" role="img" aria-label={props.label}>
      {props.values.map((v, i) => {
        const bh = (v / max) * h;
        return <rect key={i} x={i * (bw + gap)} y={h - bh} width={bw} height={Math.max(bh, 1)} rx={4} fill={i === n - 1 ? 'var(--accent)' : 'var(--surface3)'} />;
      })}
      {ty !== undefined && <line x1={0} x2={W} y1={ty} y2={ty} stroke="var(--muted)" strokeDasharray="4 4" />}
      {props.labels.map((l, i) => (
        <text key={i} x={i * (bw + gap) + bw / 2} y={h + 18} textAnchor="middle">{l}</text>
      ))}
    </svg>
  );
}
