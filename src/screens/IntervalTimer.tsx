import { Check, Pause, Play, SkipForward, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  adjustCurrent, adjusted, buildPlan, clock, elapsedSec, isPreset, newTimer, pause, positionAt, rideMinutes, skipSegment, start, totalSeconds,
  type PresetId, type RidePlan, type Segment, type TimerState,
} from '../domain/intervals';
import { toISODate } from '../domain/week';
import { go } from '../router';
import { repo } from '../store';
import { ridePath, saveRideTimer, useRideTimer } from '../ui/rideTimer';
import { useNow } from '../ui/rest';
import { changeCue, finishCue, pip, unlockTones } from '../ui/tones';
import '../ui/ride.css';

const SHORT: Record<PresetId, string> = { tempo: 'Tempo', vo2: 'VO2', z2: 'Zone 2', easy: 'Easy' };
const KIND_LABEL: Record<Segment['kind'], string> = { warmup: 'Warm-up', work: 'Work', recover: 'Recover', cooldown: 'Cool-down' };
/** Below this, "End" offers to discard instead of log. */
const MIN_LOG_SEC = 5 * 60;

type WakeLockNav = { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } };
type Sentinel = { released: boolean; release: () => Promise<void> };

/** Keeps the screen on while `active` (same pattern as Train). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const wl = (navigator as unknown as WakeLockNav).wakeLock;
    if (!wl) return;
    let sentinel: Sentinel | null = null;
    let alive = true;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
      try {
        const s = await wl.request('screen');
        if (alive) sentinel = s;
        else void s.release().catch(() => {});
      } catch {
        /* refused (e.g. low power mode) */
      }
    };
    const onVisible = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}

const queryMinutes = (): number | undefined => {
  const m = window.location.hash.match(/[?&]min=(\d+)/);
  return m ? Number(m[1]) : undefined;
};

export function IntervalTimer({ preset: raw }: { preset?: string }) {
  const stored = useRideTimer();
  const preset: PresetId = isPreset(raw) ? raw : 'z2';
  const [draft, setDraft] = useState<TimerState>(() => newTimer(preset, preset === 'z2' || preset === 'easy' ? queryMinutes() : undefined));

  // A different ride is already running: don't silently replace it.
  if (stored && stored.preset !== preset) {
    const other = buildPlan(stored.preset, { minutes: stored.minutes });
    return (
      <div className="rt">
        <div className="rt-top">
          <button className="icon-btn" type="button" aria-label="Close" onClick={() => go('')}><X /></button>
        </div>
        <div className="rt-conflict">
          <div className="eyebrow">Ride in progress</div>
          <div className="rt-title">{other.name}</div>
          <p className="muted" style={{ margin: 0 }}>Finish or end it before starting a {SHORT[preset]} ride.</p>
          <button className="btn primary block" type="button" onClick={() => go(ridePath(stored.preset, stored.minutes))}>Resume {SHORT[stored.preset]}</button>
          <button className="btn ghost block" type="button" onClick={() => { saveRideTimer(null); setDraft(newTimer(preset, draft.minutes)); }}>
            Discard it and start {SHORT[preset]}
          </button>
        </div>
      </div>
    );
  }

  return <TimerView t={stored ?? draft} />;
}

function TimerView({ t }: { t: TimerState }) {
  const [confirm, setConfirm] = useState<'end' | null>(null);
  const plan: RidePlan = buildPlan(t.preset, { minutes: t.minutes });
  const segs = adjusted(plan.segments, t.adjust);
  const total = totalSeconds(segs);
  const started = t.startedAt !== undefined;
  const paused = t.pausedAt !== undefined;

  // Wall-clock based: re-render a few times a second, but always read the real time.
  const probe = positionAt(segs, elapsedSec(t, Date.now()));
  const running = started && !paused && !probe.done;
  useNow(250, running);
  const elapsed = Math.min(total, elapsedSec(t, Date.now()));
  const pos = positionAt(segs, elapsed);
  const seg = segs[pos.index];
  const next = segs.slice(pos.index + 1).find((s) => s.seconds > 0);
  const done = started && pos.done;

  useWakeLock(started && !done);

  // Audio cues: only for transitions observed live (no burst of stale beeps after backgrounding).
  const cue = useRef<{ idx: number; left: number; at: number } | null>(null);
  useEffect(() => {
    if (!started) {
      cue.current = null;
      return;
    }
    const prev = cue.current;
    const left = Math.ceil(pos.left);
    const at = Date.now();
    cue.current = { idx: pos.index, left, at };
    if (!prev || paused || at - prev.at > 2000) return;
    if (pos.done) {
      if (prev.idx < segs.length) finishCue();
    } else if (pos.index !== prev.idx) changeCue();
    else if (left !== prev.left && left >= 1 && left <= 3) pip();
  });

  const save = (next: TimerState | null) => saveRideTimer(next);
  const onStart = () => {
    unlockTones();
    save(start(t, Date.now()));
  };
  const onPause = () => save(pause(t, Date.now()));
  const onAdjust = (d: number) => save(adjustCurrent(t, plan, Date.now(), d));
  const onSkip = () => save(skipSegment(t, plan, Date.now()));
  const onEnd = () => {
    if (!started) {
      go('');
      return;
    }
    if (!paused && !done) save(pause(t, Date.now()));
    setConfirm('end');
  };
  const keepRiding = () => {
    setConfirm(null);
    unlockTones();
    save(start(t, Date.now()));
  };
  const minutes = rideMinutes(elapsed);
  const logIt = async () => {
    await repo.logRide({ date: toISODate(new Date()), type: plan.rideType, minutes });
    save(null);
    go('');
  };
  const discard = () => {
    save(null);
    go('');
  };

  const showSheet = done || confirm === 'end';
  const loggable = done || elapsed >= MIN_LOG_SEC;
  const isWork = seg?.kind === 'work';
  const bigText = done ? clock(elapsed) : clock(pos.left);

  return (
    <div className={`rt${isWork && started ? ' is-work' : ''}`}>
      <div className="rt-top">
        <button className="icon-btn" type="button" aria-label={started ? 'End ride' : 'Close'} onClick={onEnd}><X /></button>
        <div className="rt-top-mid">
          <div className="eyebrow">{plan.name}</div>
          <div className="small muted num">{clock(elapsed)} / {clock(total)}</div>
        </div>
        <span style={{ width: 44 }} />
      </div>

      <Strip segs={segs} index={pos.index} elapsed={elapsed} />

      <section className={`rt-now k-${seg?.kind ?? 'cooldown'}`} aria-live="polite">
        <div className="rt-kind">
          {done ? 'Done' : seg ? `${KIND_LABEL[seg.kind]}${seg.label !== KIND_LABEL[seg.kind] ? ` · ${seg.label}` : ''}` : ''}
          {paused && !done && <span className="chip rt-paused">Paused</span>}
        </div>
        <div className={`rt-count num${bigText.length > 5 ? ' long' : ''}`} role="timer" aria-label={`${clock(pos.left)} left in ${seg?.label ?? 'ride'}`}>
          {bigText}
        </div>
        {seg && !done && (
          <div className="rt-target">
            {seg.target.split(' / ').map((p, i) => <span key={i} className={i === 0 ? 'z' : ''}>{p}</span>)}
          </div>
        )}
        <div className="rt-next small muted">
          {done ? 'Plan complete' : next ? <>Next: <b>{next.label}</b> · {clock(next.seconds)}</> : 'Last segment'}
        </div>
      </section>

      <div className="rt-controls">
        <button className="btn secondary rt-adj num" type="button" disabled={!started || done} onClick={() => onAdjust(-30)} aria-label="30 seconds less">−30s</button>
        {!started ? (
          <button className="btn primary rt-main" type="button" onClick={onStart}><Play aria-hidden="true" />Start</button>
        ) : paused ? (
          <button className="btn primary rt-main" type="button" disabled={done} onClick={onStart}><Play aria-hidden="true" />Resume</button>
        ) : (
          <button className="btn secondary rt-main" type="button" disabled={done} onClick={onPause}><Pause aria-hidden="true" />Pause</button>
        )}
        <button className="btn secondary rt-adj num" type="button" disabled={!started || done} onClick={() => onAdjust(30)} aria-label="30 seconds more">+30s</button>
      </div>
      <div className="rt-controls2">
        <button className="btn ghost sm" type="button" disabled={!started || done} onClick={onSkip}><SkipForward aria-hidden="true" size={18} />Skip segment</button>
        <button className="btn ghost sm" type="button" disabled={!started} onClick={onEnd}>End</button>
      </div>

      <ol className="rt-list">
        {segs.map((s, i) => {
          const state = i < pos.index ? 'past' : i === pos.index ? 'cur' : 'next';
          return (
            <li key={i} className={`k-${s.kind} ${state}`} aria-current={state === 'cur' ? 'step' : undefined}>
              <span className="rt-li-mark" aria-hidden="true">{state === 'past' ? <Check size={14} /> : null}</span>
              <span className="grow">
                <span className="rt-li-label">{s.label}</span>
                {s.kind === 'work' && <span className="rt-li-target">{s.target.split(' / ').slice(0, 2).join(' · ')}</span>}
              </span>
              <span className="num">{clock(s.seconds)}</span>
            </li>
          );
        })}
      </ol>

      {showSheet && (
        <div className="rt-sheet-wrap" role="dialog" aria-modal="true" aria-labelledby="rt-sheet-title">
          <div className="rt-sheet">
            {loggable ? (
              <>
                <div className="eyebrow">{done ? 'Ride complete' : 'End ride'}</div>
                <div className="rt-title" id="rt-sheet-title">Log ride: {SHORT[t.preset]} {minutes}&nbsp;min?</div>
                <button className="btn primary block" type="button" onClick={logIt}>Log {minutes} min</button>
                {!done && <button className="btn secondary block" type="button" onClick={keepRiding}>Keep riding</button>}
                <button className="btn ghost block danger-text" type="button" onClick={discard}>Discard</button>
              </>
            ) : (
              <>
                <div className="eyebrow">End ride</div>
                <div className="rt-title" id="rt-sheet-title">Only {clock(elapsed)} so far</div>
                <p className="small muted" style={{ margin: 0 }}>Rides under 5 minutes aren't logged.</p>
                <button className="btn primary block" type="button" onClick={keepRiding}>Keep riding</button>
                <button className="btn ghost block danger-text" type="button" onClick={discard}>End without logging</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Whole-ride strip: one block per segment, work blocks bright, fill shows elapsed. */
function Strip({ segs, index, elapsed }: { segs: Segment[]; index: number; elapsed: number }) {
  let startAt = 0;
  return (
    <div className="rt-strip" aria-hidden="true">
      {segs.map((s, i) => {
        const from = startAt;
        startAt += s.seconds;
        if (s.seconds <= 0) return null;
        const fill = i < index ? 1 : i > index ? 0 : Math.min(1, Math.max(0, (elapsed - from) / s.seconds));
        return (
          <span key={i} className={`k-${s.kind}`} style={{ flexGrow: s.seconds }}>
            <i style={{ transform: `scaleX(${fill})` }} />
          </span>
        );
      })}
    </div>
  );
}
