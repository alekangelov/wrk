import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Unit } from '../domain/units';
import { href } from '../router';

export function Header(props: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode; backTo?: string; backLabel?: string }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      {props.backTo !== undefined && (
        <a className="back" href={href(props.backTo)}>
          <ChevronLeft size={20} />
          {props.backLabel ?? 'Back'}
        </a>
      )}
      <div className="header">
        <div className="grow">
          {props.eyebrow && <div className="eyebrow">{props.eyebrow}</div>}
          <h1 className="title">{props.title}</h1>
        </div>
        {props.right}
      </div>
    </div>
  );
}

export function Card(props: { children: ReactNode; flush?: boolean; className?: string }) {
  return <section className={`card${props.flush ? ' flush' : ''}${props.className ? ` ${props.className}` : ''}`}>{props.children}</section>;
}

export function Segmented<T extends string>(props: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const n = props.options.length;
  const idx = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  return (
    <div className="seg" role="group" aria-label={props.label}>
      <span className="seg-thumb" aria-hidden="true" style={{ width: `calc((100% - 4px) / ${n})`, transform: `translateX(${idx * 100}%)` }} />
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const fmtNum = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? '' : String(v));

/** Numeric input that keeps its own text while focused and commits on blur/enter. */
export function NumInput(props: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  decimal?: boolean;
  placeholder?: string;
  center?: boolean;
}) {
  const [text, setText] = useState(fmtNum(props.value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(fmtNum(props.value));
  }, [props.value, focused]);

  const commit = () => {
    const t = text.trim().replace(',', '.');
    const v = t === '' ? undefined : Number(t);
    if (v !== undefined && Number.isNaN(v)) {
      setText(fmtNum(props.value));
      return;
    }
    if (v !== props.value) props.onCommit(v);
  };

  return (
    <input
      className={`input${props.center ? ' center' : ''}`}
      type="text"
      inputMode={props.decimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      spellCheck={false}
      enterKeyHint="done"
      aria-label={props.label}
      placeholder={props.placeholder}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function TextInput(props: { value: string; onCommit: (v: string) => void; label: string; placeholder?: string }) {
  const [text, setText] = useState(props.value);
  useEffect(() => setText(props.value), [props.value]);
  return (
    <input
      className="input text"
      type="text"
      aria-label={props.label}
      placeholder={props.placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = text.trim();
        // An empty name isn't allowed: put the saved value back instead of leaving a blank field.
        if (!v) setText(props.value);
        else if (v !== props.value) props.onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function Field(props: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="toggle">
      <input type="checkbox" role="switch" aria-label={props.label} checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <i />
    </span>
  );
}

export function LinkRow(props: { to: string; label: ReactNode; value?: ReactNode }) {
  return (
    <a className="list-row" href={href(props.to)}>
      <span className="grow">{props.label}</span>
      {props.value !== undefined && <span className="muted small num">{props.value}</span>}
      <ChevronRight className="chev" />
    </a>
  );
}

export function Stat(props: { v: ReactNode; k: string }) {
  return (
    <div className="stat">
      <div className="v">{props.v}</div>
      <div className="k">{props.k}</div>
    </div>
  );
}

export function Empty(props: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="h3">{props.title}</div>
      {props.text && <div className="small">{props.text}</div>}
      {props.action && <div style={{ marginTop: 14 }}>{props.action}</div>}
    </div>
  );
}

export const wt = (v: number, unit: Unit = 'kg') => `${Number(v.toFixed(2))} ${unit}`;

/** Compact kg/lb switch. */
export function UnitToggle(props: { unit: Unit; onChange: (u: Unit) => void; label: string }) {
  return (
    <div className="unit-toggle" role="group" aria-label={props.label}>
      <span className="seg-thumb" aria-hidden="true" style={{ width: 'calc((100% - 4px) / 2)', transform: `translateX(${props.unit === 'lb' ? 100 : 0}%)` }} />
      {(['kg', 'lb'] as const).map((u) => (
        <button key={u} type="button" aria-pressed={props.unit === u} onClick={() => props.unit !== u && props.onChange(u)}>
          {u}
        </button>
      ))}
    </div>
  );
}
export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animates a number towards `target` (ease-out cubic). Starts from 0 on mount. */
export function useCountUp(target: number, ms = 700): number {
  const [v, setV] = useState(() => (reducedMotion() ? target : 0));
  const from = useRef(v);
  useEffect(() => {
    if (reducedMotion()) {
      from.current = target;
      setV(target);
      return;
    }
    const start = performance.now();
    const f0 = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const cur = f0 + (target - f0) * (1 - Math.pow(1 - p, 3));
      from.current = cur;
      setV(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function CountUp(props: { value: number; format?: (v: number) => string }) {
  const v = useCountUp(props.value);
  return <>{(props.format ?? fmtInt)(v)}</>;
}

export const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
