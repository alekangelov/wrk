import { Bike, Settings } from 'lucide-react';
import { estMinutes, supersetLabels, unitOf } from '../db/derive';
import { go, href } from '../router';
import { repo } from '../store';
import { Card, Header, Stat, fmt1, fmtInt, wt } from '../ui/kit';
import { useOverview } from './overview';

const DAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const TIME_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const PHASE_LABEL = { cut: 'Cut', maintain: 'Maintain', bulk: 'Bulk' } as const;

const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

export function Today() {
  const o = useOverview();
  if (!o) return null;
  const { settings: s, next, active, ride } = o;
  const labels = next ? supersetLabels(next.items) : [];

  const start = async () => {
    if (!next) return;
    await repo.startWorkout(next.id);
    go('train');
  };

  const rideTitle =
    ride.kind === 'key'
      ? ride.keyType === 'tempo' ? 'Key ride · Tempo 3×12' : 'Key ride · VO2 5×4'
      : ride.kind === 'easy' ? `Easy spin · ${ride.minutes} min` : `Z2 · ${ride.minutes} min`;

  const z2Pct = Math.min(100, (o.week.z2Minutes / Math.max(1, s.z2MinutesPerWeek)) * 100);

  return (
    <div className="screen">
      <Header
        eyebrow={`${DAY_FMT.format(o.now)} · ${PHASE_LABEL[s.phase]} wk ${o.phaseWeek}`}
        title="Today"
        right={
          <a className="icon-btn" href={href('settings')} aria-label="Settings">
            <Settings />
          </a>
        }
      />

      {o.guardrail && (
        <Card>
          <div className="h3 warn-text">Deficit looks too aggressive</div>
          <div className="small muted" style={{ marginTop: 4 }}>
            {o.strengthWarn ? 'Reps dropped on 2+ lifts. ' : ''}
            {o.ratePct !== null && o.ratePct < -1 ? `Losing ${fmt1(-o.ratePct)}% a week. ` : ''}
            Add about 150 kcal a day.
          </div>
        </Card>
      )}

      {active ? (
        <Card>
          <div className="eyebrow">In progress</div>
          <div className="h2" style={{ marginTop: 4 }}>{active.name}</div>
          <div className="small muted" style={{ margin: '4px 0 14px' }}>
            {active.items.reduce((n, i) => n + i.log.filter((l) => l.done).length, 0)} of{' '}
            {active.items.reduce((n, i) => n + i.log.length, 0)} sets done
          </div>
          <a className="btn primary block" href={href('train')}>Resume {active.name}</a>
        </Card>
      ) : next ? (
        <Card>
          <div className="between">
            <span className="eyebrow">Next in queue · {s.queue.pointer % s.queue.order.length + 1} of {s.queue.order.length}</span>
            <span className="chip num">~{estMinutes(next.items)}&nbsp;min</span>
          </div>
          <div className="h2" style={{ marginTop: 6 }}>{next.name}</div>
          <ul className="ex-list">
            {next.items.map((item, i) => {
              const t = o.nextTargets[i];
              const e = o.exercises.get(item.exerciseId);
              return (
                <li key={i}>
                  <span className={labels[i] ? 'muted' : ''}>
                    {labels[i] && <span className="tag" style={{ marginRight: 6 }}>{labels[i]}</span>}
                    {e?.name ?? 'Unknown'}
                  </span>
                  <span className="num muted">
                    {item.sets}×{item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}
                    {t && t.weightKg > 0 ? ` · ${wt(t.weightKg, unitOf(e))}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
          <button className="btn primary block" type="button" onClick={start}>Start {next.name}</button>
          <div className="row" style={{ justifyContent: 'center', marginTop: 6 }}>
            <button className="btn ghost small" type="button" onClick={() => repo.skipNext()}>Skip</button>
            <a className="btn ghost small" href={href('train')}>Pick another</a>
          </div>
        </Card>
      ) : (
        <Card>
          <div className="h3">Queue is empty</div>
          <a className="btn secondary block" style={{ marginTop: 12 }} href={href('settings/queue')}>Set up queue</a>
        </Card>
      )}

      <Card>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="icon-btn" aria-hidden="true" style={{ borderRadius: 12, flex: 'none' }}><Bike /></div>
          <div className="grow">
            <div className="h3">{rideTitle}</div>
            <div className="small muted" style={{ marginTop: 2 }}>
              {[...ride.reasons, ride.keyUnlocksAt ? `Key ride unlocks ${TIME_FMT.format(ride.keyUnlocksAt)}` : ''].filter(Boolean).join('. ') || 'Conversational pace.'}
            </div>
            {ride.warning && <div className="small warn-text" style={{ marginTop: 4 }}>{ride.warning}</div>}
          </div>
        </div>
        <a className="btn secondary block sm" style={{ marginTop: 12 }} href={href('log/ride')}>Log a ride</a>
      </Card>

      <Card>
        <div className="card-title">
          <span className="eyebrow">This week</span>
          <span className={`chip${o.week.keyRides < s.keyRidesPerWeek ? ' warn' : ''}`}>
            Key ride {o.week.keyRides}/{s.keyRidesPerWeek}
          </span>
        </div>
        <div className="between small" style={{ marginBottom: 6 }}>
          <span>Z2</span>
          <span className="num">{hm(o.week.z2Minutes)} / {hm(s.z2MinutesPerWeek)}</span>
        </div>
        <div className="bar"><i style={{ width: `${z2Pct}%` }} /></div>
        <div className="grid3" style={{ marginTop: 14 }}>
          <Stat v={o.week.lifts} k="Lifts" />
          <Stat v={o.trendKg !== undefined ? fmt1(o.trendKg) : '–'} k="Trend kg" />
          <Stat v={o.kcalToday !== undefined ? fmtInt(o.kcalToday) : '–'} k={o.tdee?.adaptive === false ? 'kcal (est)' : 'kcal target'} />
        </div>
        {o.macros && (
          <div className="small muted num" style={{ marginTop: 10 }}>
            {o.macros.proteinG}&nbsp;g protein · {o.macros.fatG}&nbsp;g fat · {o.macros.carbG}&nbsp;g carbs
            {o.todayLog?.kcal !== undefined ? ` · ${fmtInt(o.todayLog.kcal)} eaten` : ''}
          </div>
        )}
        {o.trendKg === undefined && (
          <div className="small muted" style={{ marginTop: 10 }}>Log your weight to get calorie targets.</div>
        )}
        <a className="btn secondary block sm" style={{ marginTop: 12 }} href={href('log/weight')}>
          {o.todayLog?.weightKg !== undefined ? `Weight ${o.todayLog.weightKg} kg · edit` : 'Log weight'}
        </a>
      </Card>
    </div>
  );
}
