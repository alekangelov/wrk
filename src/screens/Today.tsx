import { Bike, ChevronRight, Settings, Timer } from 'lucide-react';
import { daysBetween, isSameWeek, parseISODate, startOfWeek, toISODate } from '../domain/week';
import { estMinutes, isFinished, supersetLabels, unitOf } from '../db/derive';
import { go, href } from '../router';
import { repo } from '../store';
import { Ring, Sparkline } from '../ui/charts';
import { Card, CountUp, fmt1, fmtInt, wt } from '../ui/kit';
import { ridePath, useRideTimer } from '../ui/rideTimer';
import '../ui/ride.css';
import { BackupReminder, GoalsCard, showReviewToday, WeekReviewCard } from './insights';
import { useOverview, type Overview } from './overview';
import { TodayScore } from './trophies';

const DAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const PHASE_LABEL = { cut: 'Cut', maintain: 'Maintain', bulk: 'Bulk' } as const;
const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

function greeting(d: Date) {
  const h = d.getHours();
  return h < 5 ? 'Late one' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
}

export function Today() {
  const o = useOverview();
  if (!o) return null;
  const { settings: s } = o;

  return (
    <div className="screen">
      <div className="header">
        <div className="grow">
          <div className="eyebrow">{DAY_FMT.format(o.now)}</div>
          <h1 className="title">{greeting(o.now)}</h1>
        </div>
        <a className="icon-btn" href={href('settings')} aria-label="Settings"><Settings /></a>
      </div>

      <WeekStrip o={o} />
      <TodayScore o={o} />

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

      <SessionCard o={o} />
      <RideCard o={o} />

      <div className="grid2">
        <WeightTile o={o} />
        <FuelTile o={o} />
      </div>

      {showReviewToday(o.now) && <WeekReviewCard o={o} compact />}
      <GoalsCard o={o} />
      <BackupReminder o={o} />

      <div className="small muted" style={{ textAlign: 'center', marginTop: 4 }}>
        {PHASE_LABEL[s.phase]} · week {o.phaseWeek}
      </div>
    </div>
  );
}

function WeekStrip({ o }: { o: Overview }) {
  const start = startOfWeek(o.now);
  const finished = o.workouts.filter(isFinished);
  const liftDays = new Set(finished.map((w) => toISODate(new Date(w.startedAt))));
  const rideDays = new Set(o.rides.map((r) => r.date));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const iso = toISODate(d);
    return { iso, n: d.getDate(), lift: liftDays.has(iso), ride: rideDays.has(iso), today: iso === o.today, future: iso > o.today };
  });
  const s = o.settings;
  const keyDone = o.week.keyRides >= s.keyRidesPerWeek;

  return (
    <Card>
      <div className="week">
        {days.map((d, i) => (
          <div key={d.iso} className={`wd${d.today ? ' today' : ''}${d.future ? ' future' : ''}`}>
            <span className="wd-l">{DOW[i]}</span>
            <span className="wd-n num">{d.n}</span>
            <span className="wd-dots" aria-hidden="true">
              <i className={d.lift ? 'on' : ''} />
              <i className={d.ride ? 'on ring' : 'ring'} />
            </span>
          </div>
        ))}
      </div>
      <div className="week-sum">
        <div>
          <div className="v num"><CountUp value={o.week.lifts} /></div>
          <div className="k">Lifts</div>
        </div>
        <div>
          <div className="v num">{hm(o.week.z2Minutes)}<span className="muted small"> / {hm(s.z2MinutesPerWeek)}</span></div>
          <div className="bar" style={{ height: 4, marginTop: 6 }}>
            <i style={{ width: `${Math.min(100, (o.week.z2Minutes / Math.max(1, s.z2MinutesPerWeek)) * 100)}%` }} />
          </div>
          <div className="k">Z2</div>
        </div>
        <div>
          <div className={`v num${keyDone ? '' : ' warn-text'}`}>{o.week.keyRides}/{s.keyRidesPerWeek}</div>
          <div className="k">Key ride</div>
        </div>
      </div>
    </Card>
  );
}

function SessionCard({ o }: { o: Overview }) {
  const { next, active, settings: s } = o;

  if (active) {
    const done = active.items.reduce((n, i) => n + i.log.filter((l) => l.done).length, 0);
    const total = active.items.reduce((n, i) => n + i.log.length, 0);
    return (
      <Card className="hero">
        <div className="between">
          <div>
            <div className="eyebrow">In progress</div>
            <div className="hero-title">{active.name}</div>
            <div className="small muted num">{done} of {total} sets</div>
          </div>
          <Ring value={done / Math.max(1, total)} size={60} label={`${done} of ${total} sets done`}>
            <span className="small num" style={{ fontWeight: 700 }}>{Math.round((done / Math.max(1, total)) * 100)}%</span>
          </Ring>
        </div>
        <a className="btn primary block" style={{ marginTop: 16 }} href={href('train')}>Resume</a>
      </Card>
    );
  }

  if (!next) {
    return (
      <Card>
        <div className="h3">Queue is empty</div>
        <a className="btn secondary block" style={{ marginTop: 12 }} href={href('settings/queue')}>Set up queue</a>
      </Card>
    );
  }

  const labels = supersetLabels(next.items);
  const shown = next.items.slice(0, 4);
  const more = next.items.length - shown.length;
  const start = async () => {
    await repo.startWorkout(next.id);
    go('train');
  };

  return (
    <Card className="hero">
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="eyebrow">Up next · {s.queue.pointer % s.queue.order.length + 1}/{s.queue.order.length}</div>
          <div className="hero-title">{next.name}</div>
          <div className="small muted num">{next.items.length} exercises · ~{estMinutes(next.items)}&nbsp;min</div>
        </div>
        <button className="btn ghost sm" type="button" onClick={() => repo.skipNext()} style={{ marginRight: -8 }}>Skip</button>
      </div>

      <ul className="ex-list hero-list">
        {shown.map((item, i) => {
          const t = o.nextTargets[i];
          const e = o.exercises.get(item.exerciseId);
          return (
            <li key={i}>
              <span className="grow">
                {labels[i] && <span className="tag" style={{ marginRight: 8 }}>{labels[i]}</span>}
                {e?.name ?? 'Unknown'}
              </span>
              <span className="num muted">
                {item.sets}×{item.repMin === item.repMax ? item.repMin : `${item.repMin}–${item.repMax}`}
              </span>
              <span className="num hero-weight">{t && t.weightKg > 0 ? wt(t.weightKg, unitOf(e)) : ''}</span>
            </li>
          );
        })}
      </ul>
      {more > 0 && <div className="small muted" style={{ marginTop: -6, marginBottom: 14 }}>+{more} more</div>}

      <button className="btn primary block" type="button" onClick={start}>Start {next.name}</button>
      <a className="btn ghost block small" href={href('train')} style={{ marginTop: 4 }}>Pick another session</a>
    </Card>
  );
}

function RideCard({ o }: { o: Overview }) {
  const r = o.ride;
  const label = r.kind === 'key' ? (r.keyType === 'tempo' ? 'Tempo 3×12' : 'VO2 5×4') : r.kind === 'easy' ? 'Easy spin' : 'Zone 2';
  const why = [...r.reasons, r.keyUnlocksAt ? `Key ride unlocks ${TIME_FMT.format(r.keyUnlocksAt)}` : ''].filter(Boolean).join(' · ') || 'Conversational pace';
  const rodeToday = o.rides.filter((x) => x.date === o.today).reduce((sum, x) => sum + x.minutes, 0);
  const running = useRideTimer();
  const timerPath = r.kind === 'key' ? ridePath(r.keyType ?? 'tempo') : ridePath(r.kind, r.minutes);

  return (
    <section className="card ride-wrap">
      <a className="ride-card" href={href('log/ride')} aria-label={`Log ride: ${label}, ${r.minutes} min`}>
        <div className="ride-ic" aria-hidden="true"><Bike /></div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="eyebrow">{r.kind === 'key' ? 'Key ride' : 'Ride'}{rodeToday ? ` · ${rodeToday} min logged` : ''}</div>
          <div className="h3" style={{ marginTop: 2 }}>{label}</div>
          <div className="small muted" style={{ marginTop: 2 }}>{why}</div>
          {r.warning && <div className="small warn-text" style={{ marginTop: 4 }}>{r.warning}</div>}
        </div>
        <div className="ride-min num"><CountUp value={r.minutes} /><span>min</span></div>
        <ChevronRight className="chev" aria-hidden="true" />
      </a>
      <div className="ride-acts">
        {running ? (
          <a className="btn primary sm" href={href(ridePath(running.preset, running.minutes))}><Timer aria-hidden="true" />Resume ride timer</a>
        ) : (
          <>
            <a className={`btn ${r.kind === 'key' ? 'primary' : 'secondary'} sm`} href={href(timerPath)}>
              <Timer aria-hidden="true" />{r.kind === 'key' ? 'Start intervals' : 'Ride timer'}
            </a>
            <a className="btn secondary sm" href={href('log/ride')}>Log ride</a>
          </>
        )}
      </div>
    </section>
  );
}

function WeightTile({ o }: { o: Overview }) {
  const recent = o.trend.filter((p) => daysBetween(p.date, o.today) <= 21).map((p) => p.trend);
  const weekAgo = o.trend.filter((p) => daysBetween(p.date, o.today) >= 7).at(-1)?.trend;
  const delta = o.trendKg !== undefined && weekAgo !== undefined ? o.trendKg - weekAgo : undefined;
  const loggedToday = o.todayLog?.weightKg !== undefined;

  return (
    <a className="card tile" href={href('log/weight')}>
      <div className="between">
        <span className="eyebrow">Weight</span>
        {!loggedToday && <span className="chip">Log</span>}
      </div>
      {o.trendKg !== undefined ? (
        <>
          <div className="tile-value num"><CountUp value={o.trendKg} format={fmt1} /><span className="muted small"> kg</span></div>
          <Sparkline values={recent} height={30} label="Weight trend, last 3 weeks" />
          <div className="small muted num">
            {delta !== undefined ? `${delta >= 0 ? '+' : '−'}${fmt1(Math.abs(delta))} kg this week` : 'Trend'}
          </div>
        </>
      ) : (
        <div className="small muted" style={{ marginTop: 'auto' }}>Log a morning weigh-in to start your trend.</div>
      )}
    </a>
  );
}

function FuelTile({ o }: { o: Overview }) {
  const eaten = o.todayLog?.kcal ?? 0;
  const target = o.kcalToday;
  const protein = o.todayLog?.proteinG ?? 0;
  const pTarget = o.macros?.proteinG;

  return (
    <a className="card tile" href={href('log/kcal')}>
      <span className="eyebrow">Fuel</span>
      {target !== undefined ? (
        <div className="row" style={{ marginTop: 'auto', gap: 10 }}>
          <Ring value={eaten / target} size={54} stroke={6} label={`${fmtInt(eaten)} of ${fmtInt(target)} kcal`}>
            <span className="tiny num" style={{ fontWeight: 700 }}>{Math.round((eaten / target) * 100)}%</span>
          </Ring>
          <div style={{ minWidth: 0 }}>
            <div className="num" style={{ fontWeight: 700, fontSize: 17 }}><CountUp value={Math.max(0, target - eaten)} /></div>
            <div className="tiny muted">kcal left</div>
            {pTarget !== undefined && <div className="tiny muted num" style={{ marginTop: 4, whiteSpace: 'nowrap' }}>{protein}/{pTarget}&nbsp;g&nbsp;P</div>}
          </div>
        </div>
      ) : (
        <div className="small muted" style={{ marginTop: 'auto' }}>Calorie target appears after your first weigh-in.</div>
      )}
    </a>
  );
}

// Re-exported for tests / other screens that might want the week boundaries.
export const _internal = { isSameWeek, parseISODate };
