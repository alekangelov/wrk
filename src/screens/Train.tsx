import { Check, ChevronDown, Minus, Plus, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { formatPlates, platesFor } from '../domain/plates';
import { RIR_VALUES, rirText, targetLabel, type Target } from '../domain/progression';
import { isPr, sessionPrs } from '../domain/prs';
import { current } from '../domain/queue';
import type { Unit } from '../domain/units';
import { warmupSets } from '../domain/warmup';
import { estMinutes, exposuresFor, isFinished, nextSet, supersetLabels, targetsFor, unitOf } from '../db/derive';
import type { Exercise, Workout, WorkoutItem } from '../db/schema';
import { go } from '../router';
import { repo } from '../store';
import { clearRest, startRest, useNow } from '../ui/rest';
import { Card, Empty, Header, NumInput, UnitToggle, wt } from '../ui/kit';
import { useOverview, type Overview } from './overview';
import { RestTimer } from './RestTimer';
import { WorkoutSummary } from './WorkoutSummary';
import '../ui/workout.css';

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Id of the workout just finished, so its summary survives tab switches (not reloads). */
let finishedId: string | null = null;

export function Train() {
  const o = useOverview();
  const [summaryId, setSummaryId] = useState(finishedId);
  if (!o) return null;

  const finished = summaryId ? o.workouts.find((w) => w.id === summaryId && isFinished(w)) : undefined;
  if (finished) {
    const done = () => {
      finishedId = null;
      setSummaryId(null);
      go('');
    };
    return <WorkoutSummary w={finished} o={o} onDone={done} />;
  }
  const onFinish = (id: string) => {
    finishedId = id;
    setSummaryId(id);
  };
  return o.active ? <WorkoutView w={o.active} o={o} onFinish={onFinish} /> : <SessionPicker o={o} />;
}

type Sentinel = { release: () => Promise<void>; released?: boolean };
type WakeLockNav = { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };

/**
 * Keeps the screen on while mounted (i.e. while a workout is active). The OS drops the lock
 * whenever the page is hidden, so it's re-requested when the page becomes visible again.
 * No-op where the Screen Wake Lock API is missing.
 */
function useWakeLock() {
  useEffect(() => {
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
        /* refused (e.g. low power mode) — nothing to do */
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
  }, []);
}

function SessionPicker({ o }: { o: Overview }) {
  const nextId = current(o.settings.queue);
  const inQueue = o.settings.queue.order.map((id) => o.templates.find((t) => t.id === id)).filter((t) => t !== undefined);
  const others = o.templates.filter((t) => !o.settings.queue.order.includes(t.id));
  const recent = o.workouts.filter(isFinished).slice(-12).reverse();

  const start = async (id: string) => {
    await repo.startWorkout(id);
    window.scrollTo(0, 0);
  };

  return (
    <div className="screen">
      <Header eyebrow="Pick a session" title="Train" />
      <Card flush>
        {inQueue.map((t) => (
          <button key={t.id} type="button" className="list-row" onClick={() => start(t.id)}>
            <span className="grow">
              <span className="h3">{t.name}</span>
              <span className="small muted num" style={{ display: 'block' }}>
                {t.items.length} exercises · ~{estMinutes(t.items)}&nbsp;min
              </span>
            </span>
            {t.id === nextId && <span className="chip solid">Next</span>}
          </button>
        ))}
        {others.map((t) => (
          <button key={t.id} type="button" className="list-row" onClick={() => start(t.id)}>
            <span className="grow">
              <span className="h3">{t.name}</span>
              <span className="small muted" style={{ display: 'block' }}>Not in queue</span>
            </span>
          </button>
        ))}
      </Card>

      <div className="eyebrow" style={{ marginTop: 6 }}>Recent</div>
      {recent.length === 0 ? (
        <Empty title="No workouts yet" text="Finished sessions show up here." />
      ) : (
        <Card flush>
          {recent.map((w) => {
            const done = w.items.reduce((n, i) => n + i.log.filter((s) => s.done).length, 0);
            const min = w.endedAt ? Math.round((w.endedAt - w.startedAt) / 60000) : 0;
            return (
              <div key={w.id} className="list-row" style={{ cursor: 'default' }}>
                <span className="grow">
                  <span className="h3">{w.name}</span>
                  <span className="small muted num" style={{ display: 'block' }}>
                    {DATE_FMT.format(new Date(w.startedAt))} · {done} sets · {min}&nbsp;min
                  </span>
                </span>
                <button
                  type="button"
                  className="icon-btn plain"
                  aria-label={`Delete ${w.name} workout`}
                  onClick={() => window.confirm('Delete this workout from history?') && repo.deleteWorkout(w.id)}
                >
                  <Trash2 />
                </button>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

function reasonChip(t: Target | undefined, e: Exercise | undefined): string | undefined {
  if (!t || !e) return undefined;
  return targetLabel(t, e.increment, unitOf(e));
}

/** Inline reps-in-reserve picker shown under a just-ticked set. One tap sets it and collapses. */
function RirPicker({ set, value, onPick }: { set: number; value: number | undefined; onPick: (v: number | undefined) => void }) {
  return (
    <div className="rir-pick" role="group" aria-label={`Set ${set} reps in reserve`}>
      <span className="rir-q">Reps left?</span>
      {RIR_VALUES.map((v) => (
        <button
          key={v}
          type="button"
          className="rir-opt"
          aria-pressed={value === v}
          aria-label={`${rirText(v)} reps in reserve${v === 0 ? ' (failure)' : ''}`}
          onClick={() => onPick(value === v ? undefined : v)}
        >
          {rirText(v)}
        </button>
      ))}
    </div>
  );
}

/** Weight of the next set to do (or the last set once all are done). */
const workingWeight = (item: WorkoutItem) => (item.log.find((s) => !s.done) ?? item.log.at(-1))?.weightKg ?? 0;

const platesText = (weight: number, unit: Unit) => formatPlates(platesFor(weight, unit), unit);

function ExerciseSwap({ item, e, o, onSwap }: { item: WorkoutItem; e: Exercise | undefined; o: Overview; onSwap: (id: string) => void }) {
  const options = [...o.exercises.values()]
    .filter((x) => !x.archived || x.id === item.exerciseId)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <span className="ex-swap">
      <span className="ex-name">{e?.name ?? 'Unknown exercise'}</span>
      <ChevronDown aria-hidden="true" />
      <select
        aria-label={`Swap ${e?.name ?? 'exercise'} for this workout`}
        value={item.exerciseId}
        onChange={(ev) => onSwap(ev.target.value)}
      >
        {!e && <option value={item.exerciseId}>Unknown exercise</option>}
        {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </span>
  );
}

function Warmup({ item, e, unit }: { item: WorkoutItem; e: Exercise; unit: Unit }) {
  const top = item.log.reduce((m, s) => Math.max(m, s.weightKg), 0);
  const sets = warmupSets(top, e.kind, unit, e.increment);
  if (sets.length === 0) return null;
  const barbell = e.kind === 'barbell';
  return (
    <details className="warmup">
      <summary>
        <span>Warm-up · {sets.length} {sets.length === 1 ? 'set' : 'sets'}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ol>
        {sets.map((s, k) => (
          <li key={k}>
            <span className="muted">W{k + 1}</span>
            <span>{wt(s.weight, unit)} × {s.reps}</span>
            <span className="p">{barbell ? platesText(s.weight, unit) : ''}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function WorkoutView({ w, o, onFinish }: { w: Workout; o: Overview; onFinish: (id: string) => void }) {
  useWakeLock();
  const now = useNow(30_000);
  const elapsed = Math.max(0, Math.round((now - w.startedAt) / 60000));
  /** "item-set" whose RIR picker is open (the set just ticked, or a chip tapped). */
  const [rirOpen, setRirOpen] = useState<string | null>(null);
  const history = o.workouts.filter((x) => x.id !== w.id);
  const targets = targetsFor(w.items, o.exercises, history, o.settings.phase === 'cut');
  const labels = supersetLabels(w.items);
  const totalSets = w.items.reduce((n, i) => n + i.log.length, 0);
  const doneSets = w.items.reduce((n, i) => n + i.log.filter((s) => s.done).length, 0);

  const nextUp = (() => {
    const n = nextSet(w.items);
    if (!n) return undefined;
    const name = o.exercises.get(w.items[n.item]!.exerciseId)?.name;
    return name ? `${name} set ${n.set + 1}` : undefined;
  })();

  const update = (fn: (w: Workout) => void) => repo.updateWorkout(w.id, fn);

  const setWeight = (i: number, j: number, v: number | undefined) =>
    update((x) => {
      const log = x.items[i]!.log;
      const old = log[j]!.weightKg;
      const val = v ?? 0;
      log.forEach((s, k) => {
        if (k === j || (k > j && !s.done && s.weightKg === old)) s.weightKg = val;
      });
    });

  const setReps = (i: number, j: number, v: number | undefined) =>
    update((x) => {
      x.items[i]!.log[j]!.reps = v ?? 0;
    });

  const toggle = (i: number, j: number) => {
    const item = w.items[i]!;
    const wasDone = item.log[j]!.done;
    void update((x) => {
      const s = x.items[i]!.log[j]!;
      s.done = !s.done;
      if (s.done) s.at = Date.now();
      else {
        delete s.at;
        delete s.rir;
      }
    });
    setRirOpen(wasDone ? null : `${i}-${j}`);
    if (!wasDone) {
      const nextInGroup = item.group && w.items[i + 1]?.group === item.group;
      startRest(nextInGroup ? 15 : item.restSec);
    }
  };

  const setRir = (i: number, j: number, v: number | undefined) => {
    setRirOpen(null);
    void update((x) => {
      const s = x.items[i]!.log[j]!;
      if (v === undefined) delete s.rir;
      else s.rir = v;
    });
  };

  const addSet = (i: number) =>
    update((x) => {
      const log = x.items[i]!.log;
      const last = log.at(-1) ?? { weightKg: 0, reps: x.items[i]!.repMin, done: false };
      log.push({ weightKg: last.weightKg, reps: last.reps, done: false });
    });

  const removeSet = (i: number) =>
    update((x) => {
      const log = x.items[i]!.log;
      if (log.length > 1) log.pop();
    });

  const finish = async () => {
    if (doneSets === 0 && !window.confirm('No sets ticked. Finish anyway?')) return;
    onFinish(w.id); // summary shows once the finished workout comes back from the db
    clearRest();
    await repo.finishWorkout(w.id);
    window.scrollTo(0, 0);
  };

  const swap = (i: number, exerciseId: string) => {
    const item = w.items[i]!;
    if (exerciseId === item.exerciseId) return;
    const name = o.exercises.get(exerciseId)?.name ?? 'this exercise';
    if (item.log.some((s) => s.done) && !window.confirm(`Swap to ${name}? Ticked sets for this exercise will be cleared.`)) return;
    void repo.swapExercise(w.id, i, exerciseId);
  };

  const discard = async () => {
    if (!window.confirm(`Discard ${w.name}? Logged sets will be lost.`)) return;
    clearRest();
    await repo.discardWorkout(w.id);
  };

  return (
    <div className="screen">
      <Header
        eyebrow={`${elapsed} min · ${doneSets}/${totalSets} sets`}
        title={w.name}
        right={<button className="btn primary sm" type="button" onClick={finish}>Finish</button>}
      />
      <div className="bar" style={{ height: 4 }}><i style={{ width: `${(doneSets / Math.max(1, totalSets)) * 100}%` }} /></div>

      {w.items.map((item, i) => {
        const e = o.exercises.get(item.exerciseId);
        const unit = item.unit ?? 'kg';
        const hist = exposuresFor(history, item.exerciseId, unit);
        const last = hist.at(-1);
        const prs = sessionPrs(hist, item.log);
        const chip = reasonChip(targets[i], e);
        const loaded = e?.kind === 'bodyweight-loaded';
        const plates = e?.kind === 'barbell' ? platesText(workingWeight(item), unit) : '';
        return (
          <Card key={`${i}-${item.exerciseId}`}>
            <div className="between">
              <div className="grow">
                <div className="h3">
                  {labels[i] && <span className="tag" style={{ marginRight: 8 }}>{labels[i]}</span>}
                  <ExerciseSwap item={item} e={e} o={o} onSwap={(id) => swap(i, id)} />
                </div>
                <div className="small muted num" style={{ marginTop: 2 }}>
                  {item.sets}×{item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}
                  {last ? ` · Last ${wt((last.sets.find((s) => s.done) ?? last.sets[0])?.weightKg ?? 0, unit)} × ${last.sets.filter((s) => s.done).map((s) => s.reps).join(',')}` : ''}
                </div>
                {plates && <div className="plates">{plates}</div>}
              </div>
              <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                <UnitToggle label={`${e?.name ?? 'Exercise'} unit`} unit={unit} onChange={(u) => repo.setExerciseUnit(item.exerciseId, u)} />
                {chip && <span className="chip">{chip}</span>}
              </div>
            </div>

            {e && <Warmup item={item} e={e} unit={unit} />}
            <div className="set-head">
              <span>#</span>
              <span>Prev</span>
              <span style={{ textAlign: 'center' }}>{loaded ? `+${unit}` : unit}</span>
              <span style={{ textAlign: 'center' }}>Reps</span>
              <span />
            </div>
            {item.log.map((s, j) => {
              const prev = last?.sets[j];
              const key = `${i}-${j}`;
              const picking = s.done && rirOpen === key;
              return (
                <Fragment key={j}>
                  <div className={`set-row${s.done ? ' done' : ''}`}>
                    <span className="muted num">{j + 1}</span>
                    <span className="set-prev">
                      {isPr(prs[j]) ? (
                        <span className="pr-badge" role="img" aria-label="Personal record">PR</span>
                      ) : (
                        <span className="muted num small">{prev ? `${Number(prev.weightKg.toFixed(2))}×${prev.reps}` : '–'}</span>
                      )}
                      {s.done && (
                        <button
                          type="button"
                          className={`rir-chip${s.rir === undefined ? ' empty' : ''}`}
                          aria-expanded={picking}
                          aria-label={s.rir === undefined ? `Set ${j + 1}: add reps in reserve` : `Set ${j + 1}: ${rirText(s.rir)} reps in reserve, change`}
                          onClick={() => setRirOpen(picking ? null : key)}
                        >
                          {s.rir === undefined ? '+RIR' : `RIR ${rirText(s.rir)}`}
                        </button>
                      )}
                    </span>
                    <NumInput center decimal label={`Set ${j + 1} weight`} value={s.weightKg} onCommit={(v) => setWeight(i, j, v)} />
                    <NumInput center label={`Set ${j + 1} reps`} value={s.reps} onCommit={(v) => setReps(i, j, v)} />
                    <button type="button" className="tick" aria-pressed={s.done} aria-label={`Set ${j + 1} ${s.done ? 'done' : 'not done'}`} onClick={() => toggle(i, j)}>
                      {s.done && <Check />}
                    </button>
                  </div>
                  {picking && <RirPicker set={j + 1} value={s.rir} onPick={(v) => setRir(i, j, v)} />}
                </Fragment>
              );
            })}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8, gap: 8 }}>
              <button type="button" className="icon-btn" aria-label="Remove last set" onClick={() => removeSet(i)}><Minus /></button>
              <button type="button" className="icon-btn" aria-label="Add set" onClick={() => addSet(i)}><Plus /></button>
            </div>
          </Card>
        );
      })}

      <button className="btn primary block" type="button" onClick={finish}>Finish workout</button>
      <button className="btn danger block" type="button" onClick={discard}>Discard</button>
      <div style={{ height: 120 }} />
      <RestTimer nextLabel={nextUp} />
    </div>
  );
}
