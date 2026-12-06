import { useEffect, useRef } from 'react';
import { adjustRest, beep, clearRest, useNow, useRest } from '../ui/rest';

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function RestTimer(props: { nextLabel?: string }) {
  const rest = useRest();
  const now = useNow(250, rest !== null);
  const beeped = useRef<number | null>(null);

  const remaining = rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0;
  const done = rest !== null && remaining === 0;

  useEffect(() => {
    if (!rest || !done || beeped.current === rest.endsAt) return;
    beeped.current = rest.endsAt;
    beep();
  }, [done, rest]);

  useEffect(() => {
    // Auto-dismiss 60 s after rest ends.
    if (rest && now - rest.endsAt > 60_000) clearRest();
  }, [now, rest]);

  if (!rest) return null;
  const pct = Math.min(100, ((rest.total - remaining) / rest.total) * 100);

  return (
    <div className={`timer${done ? ' done' : ''}`} role="timer" aria-label="Rest timer">
      <div className="between">
        <span className="eyebrow">{done ? 'Rest done' : 'Rest'}{props.nextLabel ? ` · ${props.nextLabel}` : ''}</span>
        <button className="btn ghost sm" type="button" onClick={clearRest} style={{ minHeight: 44, padding: '0 8px', margin: '-8px -8px -8px 0' }}>
          {done ? 'Dismiss' : 'Skip'}
        </button>
      </div>
      <div className="between" style={{ marginTop: 2 }}>
        <div className="t" aria-live={done ? 'polite' : 'off'}>{done ? 'Go' : mmss(remaining)}</div>
        {!done && (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary sm adj" type="button" onClick={() => adjustRest(-15)} aria-label="Remove 15 seconds">−15</button>
            <button className="btn secondary sm adj" type="button" onClick={() => adjustRest(15)} aria-label="Add 15 seconds">+15</button>
          </div>
        )}
      </div>
      <div className="track"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
