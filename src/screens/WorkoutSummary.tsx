import { Trophy } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { e1rm } from '../domain/e1rm';
import { newlyUnlocked } from '../domain/milestones';
import { isPr, sessionPrs } from '../domain/prs';
import type { Unit } from '../domain/units';
import { exposuresFor } from '../db/derive';
import type { Workout } from '../db/schema';
import { repo } from '../store';
import { Card, CountUp, Header, fmtInt, wt } from '../ui/kit';
import { computeGamify, useGamify } from './gamify';
import type { Overview } from './overview';
import { UnlockedChips } from './trophies';

export interface PrHit {
  exerciseName: string;
  weight: number;
  reps: number;
  unit: Unit;
  e1rm?: number; // set when it's an e1RM PR
}

/** Best PR set per workout item (highest e1RM), against workouts started before this one. */
export function prsOf(w: Workout, o: Pick<Overview, 'workouts' | 'exercises'>): PrHit[] {
  const history = o.workouts.filter((x) => x.id !== w.id && x.startedAt < w.startedAt);
  const out: PrHit[] = [];
  for (const item of w.items) {
    const unit = item.unit ?? 'kg';
    const flags = sessionPrs(exposuresFor(history, item.exerciseId, unit), item.log);
    let best: PrHit | undefined;
    let bestScore = -1;
    item.log.forEach((s, j) => {
      const f = flags[j];
      if (!isPr(f)) return;
      const score = e1rm(s.weightKg, s.reps);
      if (score <= bestScore) return;
      bestScore = score;
      best = { exerciseName: o.exercises.get(item.exerciseId)?.name ?? 'Exercise', weight: s.weightKg, reps: s.reps, unit };
      if (f.e1rm) best.e1rm = score;
    });
    if (best) out.push(best);
  }
  return out;
}

/** Sum of weight × reps over done sets, per unit (loaded bodyweight lifts count added weight). */
export function volumeByUnit(w: Workout): [Unit, number][] {
  const m = new Map<Unit, number>();
  for (const item of w.items) {
    const unit = item.unit ?? 'kg';
    for (const s of item.log) if (s.done) m.set(unit, (m.get(unit) ?? 0) + s.weightKg * s.reps);
  }
  return [...m].filter(([, v]) => v > 0);
}

export function WorkoutSummary({ w, o, onDone }: { w: Workout; o: Overview; onDone: () => void }) {
  const minutes = Math.max(0, Math.round(((w.endedAt ?? Date.now()) - w.startedAt) / 60000));
  const total = w.items.reduce((n, i) => n + i.log.length, 0);
  const done = w.items.reduce((n, i) => n + i.log.filter((s) => s.done).length, 0);
  const volume = volumeByUnit(w);
  const prs = prsOf(w, o);
  const next = o.next;

  // Milestones this workout unlocked: everything as it is now vs. the same data without it.
  const g = useGamify(o);
  const without = useMemo(() => computeGamify({ ...o, workouts: o.workouts.filter((x) => x.id !== w.id) }), [o.workouts, w.id]);
  const unlocked = useMemo(() => newlyUnlocked(without.milestones, g.milestones), [without, g]);
  const unlockedKey = unlocked.map((m) => m.id).join('|');
  useEffect(() => {
    // Shown here, so Today doesn't celebrate them a second time.
    if (unlockedKey) void repo.markCelebrated(unlockedKey.split('|'));
  }, [unlockedKey]);

  return (
    <div className="screen">
      <Header eyebrow="Workout complete" title={w.name} />

      <Card className="sum-hero">
        {prs.length > 0 && (
          <div className="sum-prs">
            <span className="tro-ic on"><Trophy aria-hidden="true" /></span>
            <div>
              <div className="sum-prs-n num"><CountUp value={prs.length} /></div>
              <div className="small muted">{prs.length === 1 ? 'Personal record' : 'Personal records'}</div>
            </div>
          </div>
        )}
        <div className="sum-stats">
          <div>
            <div className="v"><CountUp value={minutes} /><small>min</small></div>
            <div className="k">Duration</div>
          </div>
          <div>
            <div className="v"><CountUp value={done} /><small>/{total}</small></div>
            <div className="k">Sets</div>
          </div>
          <div>
            <div className="v sum-vol">
              {volume.length === 0 ? '–' : volume.map(([u, v]) => (
                <span key={u}><CountUp value={v} format={fmtInt} /><small>{u}</small></span>
              ))}
            </div>
            <div className="k">Volume</div>
          </div>
        </div>
      </Card>

      {prs.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: 6 }}>Personal records</div>
          <Card flush>
            <ul className="sum-pr">
              {prs.map((p, i) => (
                <li key={i} style={{ ['--i' as string]: i }}>
                  <span className="pr-badge">PR</span>
                  <span className="grow">
                    <span className="h3" style={{ display: 'block' }}>{p.exerciseName}</span>
                    <span className="small muted num">
                      {wt(p.weight, p.unit)} × {p.reps}{p.e1rm ? ` · e1RM ${wt(p.e1rm, p.unit)}` : ' · Rep PR'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <UnlockedChips ms={unlocked} />

      {next && (
        <Card>
          <div className="eyebrow">Next up</div>
          <div className="h3" style={{ marginTop: 2 }}>{next.name}</div>
        </Card>
      )}

      <button className="btn primary block" type="button" onClick={onDone}>Done</button>
    </div>
  );
}
