import { useState } from 'react';
import { bestE1rm } from '../domain/e1rm';
import { isStalled } from '../domain/progression';
import { summarizeWeek } from '../domain/rides';
import { setsPerMuscle } from '../domain/volume';
import { daysBetween, parseISODate, startOfWeek } from '../domain/week';
import { exposuresFor, isFinished, unitOf } from '../db/derive';
import { BarChart, LineChart } from '../ui/charts';
import { Card, Empty, Header, Segmented, Stat, fmt1, fmtInt } from '../ui/kit';
import { useOverview, type Overview } from './overview';

type Tab = 'lifts' | 'rides' | 'body';
const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function Progress() {
  const o = useOverview();
  const [tab, setTab] = useState<Tab>('lifts');
  if (!o) return null;
  return (
    <div className="screen">
      <Header eyebrow="Trends" title="Progress" />
      <Segmented
        label="Progress section"
        value={tab}
        onChange={setTab}
        options={[{ value: 'lifts', label: 'Lifts' }, { value: 'rides', label: 'Rides' }, { value: 'body', label: 'Body' }]}
      />
      {tab === 'lifts' && <Lifts o={o} />}
      {tab === 'rides' && <Rides o={o} />}
      {tab === 'body' && <Body o={o} />}
    </div>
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
          <Stat v={o.tdee ? fmtInt(o.tdee.value) : '–'} k={o.tdee?.adaptive ? 'TDEE' : 'TDEE (est)'} />
          <Stat v={avgKcal !== undefined ? fmtInt(avgKcal) : '–'} k="Avg intake 7d" />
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
