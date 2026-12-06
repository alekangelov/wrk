import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RideType } from '../domain/types';
import { parseISODate, toISODate } from '../domain/week';
import type { DayLog } from '../db/schema';
import { go } from '../router';
import { repo } from '../store';
import { Card, Field, Header, NumInput, Segmented, fmtInt } from '../ui/kit';
import { useOverview, type Overview } from './overview';

type Tab = 'body' | 'ride';

const DAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
const SHORT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' });
const RIDE_TYPES: { value: RideType; label: string }[] = [
  { value: 'z2', label: 'Z2' },
  { value: 'easy', label: 'Easy' },
  { value: 'tempo', label: 'Tempo' },
  { value: 'vo2', label: 'VO2' },
  { value: 'other', label: 'Other' },
];
const RIDE_LABEL: Record<RideType, string> = { z2: 'Z2', easy: 'Easy', tempo: 'Tempo', vo2: 'VO2', other: 'Other' };

const shift = (date: string, days: number) => {
  const d = parseISODate(date);
  d.setDate(d.getDate() + days);
  return toISODate(d);
};

export function Log({ path }: { path: string[] }) {
  const o = useOverview();
  const tab: Tab = path[0] === 'ride' ? 'ride' : 'body';
  const [date, setDate] = useState(() => toISODate(new Date()));
  if (!o) return null;
  const isToday = date === o.today;

  return (
    <div className="screen">
      <Header eyebrow={isToday ? 'Today' : DAY_FMT.format(parseISODate(date))} title="Log" />
      <Segmented<Tab>
        label="What to log"
        value={tab}
        onChange={(t) => go(t === 'ride' ? 'log/ride' : 'log')}
        options={[{ value: 'body', label: 'Weight & food' }, { value: 'ride', label: 'Ride' }]}
      />
      <div className="between">
        <button className="icon-btn" type="button" aria-label="Previous day" onClick={() => setDate(shift(date, -1))}><ChevronLeft /></button>
        <div className="h3">{isToday ? 'Today' : DAY_FMT.format(parseISODate(date))}</div>
        <button className="icon-btn" type="button" aria-label="Next day" disabled={isToday} style={isToday ? { opacity: 0.3 } : undefined} onClick={() => setDate(shift(date, 1))}>
          <ChevronRight />
        </button>
      </div>
      {tab === 'body' ? <BodyLog key={date} o={o} date={date} /> : <RideLog key={date} o={o} date={date} />}
    </div>
  );
}

function useFlash(): [string | undefined, (m: string) => void] {
  const [msg, setMsg] = useState<string>();
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(undefined), 1800);
    return () => clearTimeout(t);
  }, [msg]);
  return [msg, setMsg];
}

function BodyLog({ o, date }: { o: Overview; date: string }) {
  const day: DayLog = o.days.find((d) => d.date === date) ?? { date };
  const [weight, setWeight] = useState(day.weightKg);
  const [kcal, setKcal] = useState(day.kcal);
  const [protein, setProtein] = useState(day.proteinG);
  const [addKcal, setAddKcal] = useState<number | undefined>();
  const [addProtein, setAddProtein] = useState<number | undefined>();
  const [weightMsg, flashWeight] = useFlash();
  const [foodMsg, flashFood] = useFlash();
  const isToday = date === o.today;

  const saveWeight = async () => {
    await repo.upsertDay(date, { weightKg: weight });
    flashWeight(weight === undefined ? 'Cleared' : 'Saved');
  };
  const saveFood = async () => {
    await repo.upsertDay(date, { kcal, proteinG: protein });
    flashFood('Saved');
  };
  const quickAdd = async () => {
    if (!addKcal && !addProtein) return;
    const k = addKcal ? (kcal ?? 0) + addKcal : kcal;
    const p = addProtein ? (protein ?? 0) + addProtein : protein;
    setKcal(k);
    setProtein(p);
    setAddKcal(undefined);
    setAddProtein(undefined);
    await repo.upsertDay(date, { kcal: k, proteinG: p });
    flashFood('Added');
  };

  return (
    <>
      <Card>
        <div className="card-title">
          <span className="eyebrow">Weight</span>
          {o.trendKg !== undefined && <span className="chip num">Trend {o.trendKg.toFixed(1)}&nbsp;kg</span>}
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="kg"><NumInput decimal label="Weight in kg" value={weight} onCommit={setWeight} placeholder="e.g. 81.4" /></Field>
          <button className="btn primary sm" type="button" style={{ minHeight: 44 }} onClick={saveWeight}>Save</button>
        </div>
        {weightMsg && <div className="small muted" role="status" style={{ marginTop: 8 }}>{weightMsg}</div>}
      </Card>

      <Card>
        <div className="card-title">
          <span className="eyebrow">Food</span>
          {isToday && o.kcalToday !== undefined && (
            <span className="chip num">Target {fmtInt(o.kcalToday)}{o.macros ? ` · ${o.macros.proteinG} g P` : ''}</span>
          )}
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="kcal"><NumInput label="Calories eaten" value={kcal} onCommit={setKcal} /></Field>
          <Field label="Protein g"><NumInput label="Protein in grams" value={protein} onCommit={setProtein} /></Field>
          <button className="btn primary sm" type="button" style={{ minHeight: 44 }} onClick={saveFood}>Save</button>
        </div>
        <div className="divider" style={{ margin: '14px 0 10px' }} />
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="+ kcal"><NumInput label="Add calories" value={addKcal} onCommit={setAddKcal} /></Field>
          <Field label="+ protein g"><NumInput label="Add protein" value={addProtein} onCommit={setAddProtein} /></Field>
          <button className="btn secondary sm" type="button" style={{ minHeight: 44 }} onClick={quickAdd}>Add</button>
        </div>
        {foodMsg && <div className="small muted" role="status" style={{ marginTop: 8 }}>{foodMsg}</div>}
      </Card>
    </>
  );
}

function RideLog({ o, date }: { o: Overview; date: string }) {
  const [rideType, setRideType] = useState<RideType>(o.ride.kind === 'key' ? o.ride.keyType ?? 'tempo' : o.ride.kind === 'easy' ? 'easy' : 'z2');
  const [minutes, setMinutes] = useState<number | undefined>(o.ride.minutes);
  const [msg, flash] = useFlash();
  const rides = o.rides.filter((r) => r.date === date);
  const weekRides = o.rides.filter((r) => r.date !== date && r.date <= o.today).slice(-6).reverse();

  const logRide = async () => {
    if (!minutes || minutes <= 0) return;
    await repo.logRide({ date, type: rideType, minutes });
    flash(`Logged ${RIDE_LABEL[rideType]} · ${minutes} min`);
  };

  return (
    <>
      <Card>
        <Segmented label="Ride type" options={RIDE_TYPES} value={rideType} onChange={setRideType} />
        <div className="row" style={{ alignItems: 'flex-end', marginTop: 12 }}>
          <Field label="Minutes"><NumInput label="Ride minutes" value={minutes} onCommit={setMinutes} /></Field>
          <button className="btn primary sm" type="button" style={{ minHeight: 44 }} onClick={logRide}>Log ride</button>
        </div>
        {msg && <div className="small muted" role="status" style={{ marginTop: 8 }}>{msg}</div>}
      </Card>

      {rides.length > 0 && (
        <Card flush>
          {rides.map((r) => (
            <div key={r.id} className="list-row" style={{ cursor: 'default' }}>
              <span className="grow">{RIDE_LABEL[r.type]}</span>
              <span className="num muted">{r.minutes}&nbsp;min</span>
              <button className="icon-btn plain" type="button" aria-label={`Delete ${RIDE_LABEL[r.type]} ride`} onClick={() => repo.deleteRide(r.id)}>
                <Trash2 />
              </button>
            </div>
          ))}
        </Card>
      )}

      {weekRides.length > 0 && (
        <>
          <div className="eyebrow">Earlier</div>
          <Card flush>
            {weekRides.map((r) => (
              <div key={r.id} className="list-row" style={{ cursor: 'default' }}>
                <span className="grow">{RIDE_LABEL[r.type]}</span>
                <span className="num muted small">{SHORT.format(parseISODate(r.date))} · {r.minutes}&nbsp;min</span>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
