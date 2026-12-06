import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { RideType } from '../domain/types';
import { parseISODate, toISODate } from '../domain/week';
import { repo } from '../store';
import { Card, Field, Header, NumInput, Segmented, fmtInt } from '../ui/kit';
import { useOverview } from './overview';

const DAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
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

export function Log() {
  const o = useOverview();
  const [date, setDate] = useState(() => toISODate(new Date()));
  const [rideType, setRideType] = useState<RideType>('z2');
  const [minutes, setMinutes] = useState<number | undefined>(60);
  const [addKcal, setAddKcal] = useState<number | undefined>();
  const [addProtein, setAddProtein] = useState<number | undefined>();
  if (!o) return null;

  const day = o.days.find((d) => d.date === date) ?? { date };
  const rides = o.rides.filter((r) => r.date === date);
  const isToday = date === o.today;

  const quickAdd = async () => {
    const patch: { kcal?: number; proteinG?: number } = {};
    if (addKcal) patch.kcal = (day.kcal ?? 0) + addKcal;
    if (addProtein) patch.proteinG = (day.proteinG ?? 0) + addProtein;
    if (Object.keys(patch).length === 0) return;
    await repo.upsertDay(date, patch);
    setAddKcal(undefined);
    setAddProtein(undefined);
  };

  const logRide = async () => {
    if (!minutes || minutes <= 0) return;
    await repo.logRide({ date, type: rideType, minutes });
  };

  return (
    <div className="screen">
      <Header eyebrow={isToday ? 'Today' : DAY_FMT.format(parseISODate(date))} title="Log" />

      <div className="between">
        <button className="icon-btn" type="button" aria-label="Previous day" onClick={() => setDate(shift(date, -1))}><ChevronLeft /></button>
        <div className="h3">{DAY_FMT.format(parseISODate(date))}</div>
        <button className="icon-btn" type="button" aria-label="Next day" disabled={isToday} style={isToday ? { opacity: 0.3 } : undefined} onClick={() => setDate(shift(date, 1))}>
          <ChevronRight />
        </button>
      </div>

      <Card>
        <div className="card-title">
          <span className="eyebrow">Body &amp; food</span>
          {isToday && o.kcalToday !== undefined && (
            <span className="chip num">Target {fmtInt(o.kcalToday)}{o.macros ? ` · ${o.macros.proteinG} g P` : ''}</span>
          )}
        </div>
        <div className="grid3">
          <Field label="Weight kg">
            <NumInput decimal label="Weight in kg" value={day.weightKg} onCommit={(v) => repo.upsertDay(date, { weightKg: v })} />
          </Field>
          <Field label="kcal">
            <NumInput label="Calories eaten" value={day.kcal} onCommit={(v) => repo.upsertDay(date, { kcal: v })} />
          </Field>
          <Field label="Protein g">
            <NumInput label="Protein in grams" value={day.proteinG} onCommit={(v) => repo.upsertDay(date, { proteinG: v })} />
          </Field>
        </div>
        <div className="divider" style={{ margin: '14px 0 10px' }} />
        <div className="eyebrow" style={{ marginBottom: 8 }}>Quick add</div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="+ kcal"><NumInput label="Add calories" value={addKcal} onCommit={setAddKcal} /></Field>
          <Field label="+ protein g"><NumInput label="Add protein" value={addProtein} onCommit={setAddProtein} /></Field>
          <button className="btn secondary sm" type="button" style={{ minHeight: 44 }} onClick={quickAdd}>Add</button>
        </div>
      </Card>

      <Card>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Ride</div>
        <Segmented label="Ride type" options={RIDE_TYPES} value={rideType} onChange={setRideType} />
        <div className="row" style={{ alignItems: 'flex-end', marginTop: 12 }}>
          <Field label="Minutes"><NumInput label="Ride minutes" value={minutes} onCommit={setMinutes} /></Field>
          <button className="btn primary sm" type="button" style={{ minHeight: 44 }} onClick={logRide}>Log ride</button>
        </div>
        {rides.length > 0 && (
          <div style={{ marginTop: 8 }}>
            {rides.map((r) => (
              <div key={r.id} className="list-row" style={{ cursor: 'default' }}>
                <span className="grow">{RIDE_LABEL[r.type]}</span>
                <span className="num muted">{r.minutes}&nbsp;min</span>
                <button className="icon-btn plain" type="button" aria-label={`Delete ${RIDE_LABEL[r.type]} ride`} onClick={() => repo.deleteRide(r.id)}>
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
