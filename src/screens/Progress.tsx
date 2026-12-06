import { useState } from 'react';
import { bestE1rm } from '../domain/e1rm';
import { isStalled } from '../domain/progression';
import { summarizeWeek } from '../domain/rides';
import { setsPerMuscle } from '../domain/volume';
import { daysBetween, isSameWeek, parseISODate, startOfWeek, toISODate } from '../domain/week';
import { exposuresFor, isFinished, unitOf } from '../db/derive';
import { BarChart, ComboChart, LineChart } from '../ui/charts';
import { Card, CountUp, Empty, Header, Segmented, Stat, fmt1 } from '../ui/kit';
import { useOverview, type Overview } from './overview';

type Tab = 'overview' | 'lifts' | 'rides' | 'body';
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function Progress() {
  const o = useOverview();
  const [tab, setTab] = useState<Tab>('overview');
  if (!o) return null;
  return (
    <div className="screen">
      <Header eyebrow="Trends" title="Stats" />
      <Segmented
        label="Stats section"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'lifts', label: 'Lifts' },
          { value: 'rides', label: 'Rides' },
          { value: 'body', label: 'Body' },
        ]}
      />
      {tab === 'overview' && <OverviewTab o={o} />}
      {tab === 'lifts' && <Lifts o={o} />}
      {tab === 'rides' && <Rides o={o} />}
      {tab === 'body' && <Body o={o} />}
    </div>
  );
}

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function OverviewTab({ o }: { o: Overview }) {
  const finished = o.workouts.filter(isFinished);
  const liftDays = new Set(finished.map((w) => toISODate(new Date(w.startedAt))));
  const rideDays = new Set(o.rides.map((r) => r.date));

  // Last 30 days: calories (bars) vs weight trend (line)
  const days30 = Array.from({ length: 30 }, (_, i) => {
    const d = parseISODate(o.today);
    d.setDate(d.getDate() - 29 + i);
    return d;
  });
  const iso30 = days30.map(toISODate);
  const dayMap = new Map(o.days.map((d) => [d.date, d]));
  const trendMap = new Map(o.trend.map((p) => [p.date, p.trend]));
  const kcal30 = iso30.map((d) => dayMap.get(d)?.kcal);
  const trend30 = iso30.map((d) => trendMap.get(d));
  const hasBody = kcal30.some((v) => v !== undefined) || trend30.some((v) => v !== undefined);

  // Last 7 days summary
  const last7 = new Set(iso30.slice(-7));
  const lifts7 = finished.filter((w) => last7.has(toISODate(new Date(w.startedAt)))).length;
  const ride7 = o.rides.filter((r) => last7.has(r.date)).reduce((s, r) => s + r.minutes, 0);
  const kcal7 = o.days.filter((d) => last7.has(d.date) && d.kcal !== undefined);
  const avgKcal7 = kcal7.length ? kcal7.reduce((s, d) => s + (d.kcal ?? 0), 0) / kcal7.length : undefined;
  const trendAgo = o.trend.filter((p) => daysBetween(p.date, o.today) >= 7).at(-1)?.trend;
  const wChange = o.trendKg !== undefined && trendAgo !== undefined ? o.trendKg - trendAgo : undefined;

  // Weekly load, 8 weeks: ride hours + lift sessions
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = startOfWeek(o.now);
    d.setDate(d.getDate() - (7 - i) * 7);
    return d;
  });
  const rideHours = weeks.map((w) => o.rides.filter((r) => isSameWeek(parseISODate(r.date), w)).reduce((s, r) => s + r.minutes, 0) / 60);
  const liftCounts = weeks.map((w) => finished.filter((x) => isSameWeek(new Date(x.startedAt), w)).length);

  // Activity calendar: 5 weeks ending this week
  const calStart = startOfWeek(o.now);
  calStart.setDate(calStart.getDate() - 28);
  const cal = Array.from({ length: 35 }, (_, i) => {
    const d = new Date(calStart);
    d.setDate(d.getDate() + i);
    const iso = toISODate(d);
    return { iso, day: d.getDate(), lift: liftDays.has(iso), ride: rideDays.has(iso), future: iso > o.today, today: iso === o.today };
  });

  return (
    <>
      <Card>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Last 7 days</div>
        <div className="grid2" style={{ rowGap: 14 }}>
          <Stat v={<CountUp value={lifts7} />} k="Lifts" />
          <Stat v={<><CountUp value={ride7 / 60} format={fmt1} /> h</>} k="Riding" />
          <Stat v={avgKcal7 !== undefined ? <CountUp value={avgKcal7} /> : '–'} k="Avg kcal" />
          <Stat v={wChange !== undefined ? `${wChange >= 0 ? '+' : '−'}${fmt1(Math.abs(wChange))} kg` : '–'} k="Weight trend" />
        </div>
      </Card>

      <Card>
        <div className="between" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Training load · 8 weeks</span>
        </div>
        <BarChart
          label="Ride hours per week with number of lifting sessions above each bar, last 8 weeks"
          values={rideHours}
          labels={weeks.map((w) => SHORT.format(w).split(' ')[0]!)}
          annotations={liftCounts.map((n) => (n ? String(n) : ''))}
        />
        <div className="legend" style={{ marginTop: 6 }}>
          <span><i style={{ background: 'var(--accent)' }} />Ride hours</span>
          <span>Number above bar = lift sessions</span>
        </div>
      </Card>

      <Card>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Weight vs calories · 30 days</div>
        {hasBody ? (
          <>
            <ComboChart
              label="Daily calories as bars with weight trend line, last 30 days"
              days={days30.map((d) => d.getTime())}
              bars={kcal30}
              line={trend30}
              {...(o.kcalTarget !== undefined ? { barTarget: o.kcalTarget } : {})}
              leftLabel={SHORT.format(days30[0]!)}
              rightLabel="Today"
            />
            <div className="legend" style={{ marginTop: 6 }}>
              <span><i style={{ background: 'var(--surface3)' }} />kcal</span>
              <span><i style={{ background: 'var(--accent)' }} />Weight trend</span>
              {o.kcalTarget !== undefined && <span>- - target</span>}
            </div>
          </>
        ) : (
          <Empty title="Nothing logged yet" text="Log weight and calories to see how they move together." />
        )}
      </Card>

      <Card>
        <div className="between" style={{ marginBottom: 10 }}>
          <span className="eyebrow">Activity · 5 weeks</span>
          <div className="legend">
            <span><i style={{ background: 'var(--accent)' }} />Lift</span>
            <span><i style={{ boxShadow: 'inset 0 0 0 2px var(--accent)' }} />Ride</span>
          </div>
        </div>
        <div className="cal" role="img" aria-label="Calendar of lifting and riding days, last 5 weeks">
          {DOW.map((d, i) => <div key={`h${i}`} className="dow">{d}</div>)}
          {cal.map((c) => (
            <div key={c.iso} className={`d${c.lift ? ' lift' : ''}${c.ride ? ' ride' : ''}${c.future ? ' future' : ''}${c.today ? ' today' : ''}`}>
              {c.day}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

function Lifts({ o }: { o: Overview }) {
  const finished = o.workouts.filter(isFinished);
  const rows = [...o.exercises.values()]
    .map((e) => {
      const h = exposuresFor(finished, e.id, unitOf(e));
      const series = h.map((x) => ({ x: parseISODate(x.date).getTime(), y: bestE1rm(x, e.kind) }));
      return { e, h, series };
    })
    .filter((r) => r.h.length > 0)
    .sort((a, b) => b.h.length - a.h.length);
  const [selected, setSelected] = useState<string | undefined>();
  const sel = rows.find((r) => r.e.id === selected) ?? rows[0];

  if (!sel) {
    return <Empty title="No lifts logged yet" text="Finish a workout and your estimated maxes show up here." />;
  }

  const first = sel.series[0]!;
  const last = sel.series.at(-1)!;
  const volume = setsPerMuscle(
    finished.flatMap((w) => w.items.flatMap((i) => i.log.map((s) => ({ exerciseId: i.exerciseId, done: s.done, at: s.at ?? w.startedAt })))),
    Object.fromEntries([...o.exercises.values()].map((e) => [e.id, e.muscles])),
    o.now,
  );

  return (
    <>
      <Card>
        <div className="between">
          <div>
            <div className="eyebrow">{sel.e.name} · e1RM</div>
            <div className="num" style={{ fontSize: 28, fontWeight: 700, marginTop: 2 }}>
              {fmt1(last.y)} <span className="muted small">{unitOf(sel.e)}</span>
            </div>
          </div>
          {sel.series.length > 1 && (
            <span className="h3 num">{last.y - first.y >= 0 ? '+' : '−'}{fmt1(Math.abs(last.y - first.y))}&nbsp;{unitOf(sel.e)}</span>
          )}
        </div>
        <LineChart
          label={`${sel.e.name} estimated one-rep max over time`}
          line={sel.series}
          leftLabel={SHORT.format(new Date(first.x))}
          rightLabel={SHORT.format(new Date(last.x))}
        />
      </Card>

      <Card flush>
        {rows.map((r) => {
          const lastY = r.series.at(-1)!.y;
          const prev = r.series.at(-2)?.y;
          const stalled = isStalled(r.h);
          return (
            <button key={r.e.id} type="button" className="list-row" aria-pressed={r.e.id === sel.e.id} onClick={() => setSelected(r.e.id)}>
              <span className="grow" style={{ fontWeight: r.e.id === sel.e.id ? 700 : 400 }}>{r.e.name}</span>
              <span className="num muted small">{fmt1(lastY)}</span>
              {stalled ? (
                <span className="chip warn">Stall</span>
              ) : prev !== undefined ? (
                <span className="num small" style={{ minWidth: 48, textAlign: 'right' }}>
                  {lastY > prev ? '▲' : lastY < prev ? '▼' : '–'} {fmt1(Math.abs(lastY - prev))}
                </span>
              ) : (
                <span className="small muted" style={{ minWidth: 48, textAlign: 'right' }}>new</span>
              )}
            </button>
          );
        })}
      </Card>

      <Card>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Hard sets · last 7 days</div>
        {Object.keys(volume).length === 0 ? (
          <div className="small muted">No sets this week.</div>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {Object.entries(volume)
              .sort((a, b) => b[1] - a[1])
              .map(([m, n]) => (
                <div key={m} className="between small">
                  <span style={{ textTransform: 'capitalize' }}>{m.replace('-', ' ')}</span>
                  <span className={`num${n < 8 && !['abs', 'calves'].includes(m) ? ' warn-text' : ''}`}>{n}</span>
                </div>
              ))}
          </div>
        )}
      </Card>
    </>
  );
}

function Rides({ o }: { o: Overview }) {
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = startOfWeek(o.now);
    d.setDate(d.getDate() - (7 - i) * 7); // i = 7 → this week
    return d;
  });
  const z2 = weeks.map((w) => summarizeWeek(o.rides, w).z2Minutes / 60);
  const keys = o.rides.filter((r) => r.type === 'tempo' || r.type === 'vo2').slice(-8).reverse();

  return (
    <>
      <Card>
        <div className="between" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Z2 hours per week</span>
          <span className="small muted num">target {fmt1(o.settings.z2MinutesPerWeek / 60)}&nbsp;h</span>
        </div>
        <BarChart label="Z2 hours per week, last 8 weeks" values={z2} labels={weeks.map((w) => SHORT.format(w).split(' ')[0]!)} target={o.settings.z2MinutesPerWeek / 60} />
      </Card>
      <div className="eyebrow">Key rides</div>
      {keys.length === 0 ? (
        <Empty title="No key rides yet" text="Tempo and VO2 sessions show up here." />
      ) : (
        <Card flush>
          {keys.map((r) => (
            <div key={r.id} className="list-row" style={{ cursor: 'default' }}>
              <span className="grow">{r.type === 'tempo' ? 'Tempo' : 'VO2'}</span>
              <span className="num muted small">{SHORT.format(parseISODate(r.date))} · {r.minutes}&nbsp;min</span>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function Body({ o }: { o: Overview }) {
  const recent = o.days.filter((d) => daysBetween(d.date, o.today) <= 60);
  const raw = recent.filter((d) => d.weightKg !== undefined).map((d) => ({ x: parseISODate(d.date).getTime(), y: d.weightKg! }));
  const line = o.trend.filter((p) => daysBetween(p.date, o.today) <= 60).map((p) => ({ x: parseISODate(p.date).getTime(), y: p.trend }));
  const week = o.days.filter((d) => daysBetween(d.date, o.today) < 7 && d.kcal !== undefined);
  const avgKcal = week.length ? week.reduce((s, d) => s + (d.kcal ?? 0), 0) / week.length : undefined;

  return (
    <>
      <Card>
        <div className="eyebrow">Weight · trend</div>
        <div className="num" style={{ fontSize: 28, fontWeight: 700, margin: '2px 0 6px' }}>
          {o.trendKg !== undefined ? fmt1(o.trendKg) : '–'} <span className="muted small">kg</span>
        </div>
        {line.length > 0 ? (
          <LineChart
            label="Bodyweight trend, last 60 days"
            line={line}
            dots={raw}
            format={(v) => v.toFixed(1)}
            leftLabel={SHORT.format(new Date(line[0]!.x))}
            rightLabel={SHORT.format(new Date(line.at(-1)!.x))}
          />
        ) : (
          <Empty title="No weigh-ins yet" text="Log your morning weight on the Log tab." />
        )}
      </Card>
      <Card>
        <div className="grid3">
          <Stat v={o.ratePct !== null ? `${o.ratePct >= 0 ? '+' : '−'}${fmt1(Math.abs(o.ratePct))}%` : '–'} k="Per week" />
          <Stat v={o.tdee ? <CountUp value={o.tdee.value} /> : '–'} k={o.tdee?.adaptive ? 'TDEE' : 'TDEE (est)'} />
          <Stat v={avgKcal !== undefined ? <CountUp value={avgKcal} /> : '–'} k="Avg intake 7d" />
        </div>
        {o.tdee && !o.tdee.adaptive && (
          <div className="small muted" style={{ marginTop: 10 }}>
            Estimate until 14 days of calories and weigh-ins are logged. Then it's calculated from your data.
          </div>
        )}
      </Card>
    </>
  );
}
