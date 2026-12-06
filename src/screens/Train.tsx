import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import type { Target } from '../domain/progression';
import { current } from '../domain/queue';
import { estMinutes, exposuresFor, isFinished, supersetLabels, targetsFor, unitOf } from '../db/derive';
import type { Exercise, Workout } from '../db/schema';
import { go } from '../router';
import { repo } from '../store';
import { startRest, useNow } from '../ui/rest';
import { Card, Empty, Header, NumInput, UnitToggle, wt } from '../ui/kit';
import { useOverview, type Overview } from './overview';
import { RestTimer } from './RestTimer';

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function Train() {
  const o = useOverview();
  if (!o) return null;
  return o.active ? <WorkoutView w={o.active} o={o} /> : <SessionPicker o={o} />;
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
  switch (t.reason) {
    case 'increase': return `+${e.increment} ${unitOf(e)}`;
    case 'deload': return 'Deload −10%';
    case 'cut-hold': return 'Cut: hold';
    case 'first': return 'First time';
    default: return 'Hold';
  }
}

function WorkoutView({ w, o }: { w: Workout; o: Overview }) {
  const now = useNow(30_000);
  const elapsed = Math.max(0, Math.round((now - w.startedAt) / 60000));
  const history = o.workouts.filter((x) => x.id !== w.id);
  const targets = targetsFor(w.items, o.exercises, history, o.settings.phase === 'cut');
  const labels = supersetLabels(w.items);
  const totalSets = w.items.reduce((n, i) => n + i.log.length, 0);
  const doneSets = w.items.reduce((n, i) => n + i.log.filter((s) => s.done).length, 0);

  const nextUp = (() => {
    for (const item of w.items) {
      const j = item.log.findIndex((s) => !s.done);
      if (j >= 0) return `${o.exercises.get(item.exerciseId)?.name ?? ''} set ${j + 1}`;
    }
    return undefined;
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
      else delete s.at;
    });
    if (!wasDone) {
      const nextInGroup = item.group && w.items[i + 1]?.group === item.group;
      startRest(nextInGroup ? 15 : item.restSec);
    }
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
    await repo.finishWorkout(w.id);
    go('');
  };

  const discard = async () => {
    if (!window.confirm(`Discard ${w.name}? Logged sets will be lost.`)) return;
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
        const last = exposuresFor(history, item.exerciseId, unit).at(-1);
        const chip = reasonChip(targets[i], e);
        const loaded = e?.kind === 'bodyweight-loaded';
        return (
          <Card key={i}>
            <div className="between">
              <div className="grow">
                <div className="h3">
                  {labels[i] && <span className="tag" style={{ marginRight: 8 }}>{labels[i]}</span>}
                  {e?.name ?? 'Unknown exercise'}
                </div>
                <div className="small muted num" style={{ marginTop: 2 }}>
                  {item.sets}×{item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}
                  {last ? ` · Last ${wt(last.sets[0]?.weightKg ?? 0, unit)} × ${last.sets.filter((s) => s.done).map((s) => s.reps).join(',')}` : ''}
                </div>
              </div>
              <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                <UnitToggle label={`${e?.name ?? 'Exercise'} unit`} unit={unit} onChange={(u) => repo.setExerciseUnit(item.exerciseId, u)} />
                {chip && <span className="chip">{chip}</span>}
              </div>
            </div>

            <div className="set-head">
              <span>#</span>
              <span>Prev</span>
              <span style={{ textAlign: 'center' }}>{loaded ? `+${unit}` : unit}</span>
              <span style={{ textAlign: 'center' }}>Reps</span>
              <span />
            </div>
            {item.log.map((s, j) => {
              const prev = last?.sets[j];
              return (
                <div key={j} className={`set-row${s.done ? ' done' : ''}`}>
                  <span className="muted num">{j + 1}</span>
                  <span className="muted num small">{prev ? `${Number(prev.weightKg.toFixed(2))}×${prev.reps}` : '–'}</span>
                  <NumInput center decimal label={`Set ${j + 1} weight`} value={s.weightKg} onCommit={(v) => setWeight(i, j, v)} />
                  <NumInput center label={`Set ${j + 1} reps`} value={s.reps} onCommit={(v) => setReps(i, j, v)} />
                  <button type="button" className="tick" aria-pressed={s.done} aria-label={`Set ${j + 1} ${s.done ? 'done' : 'not done'}`} onClick={() => toggle(i, j)}>
                    {s.done && <Check />}
                  </button>
                </div>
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
