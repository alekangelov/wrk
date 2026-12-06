import { Bike, BookmarkPlus, ChevronLeft, ChevronRight, Drumstick, Flame, Scale, Timer, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RideType } from '../domain/types';
import { parseISODate, toISODate } from '../domain/week';
import type { DayLog, SavedMeal } from '../db/schema';
import { go, href } from '../router';
import { repo } from '../store';
import { Card, Header, Segmented, fmtInt } from '../ui/kit';
import { ridePath } from '../ui/rideTimer';
import '../ui/meals.css';
import { useOverview, type Overview } from './overview';

type Entry = 'weight' | 'kcal' | 'protein' | 'ride';
const ENTRIES: Entry[] = ['weight', 'kcal', 'protein', 'ride'];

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

/** Date being logged; kept outside the component so it survives opening/closing an entry. */
let selectedDate: string | undefined;

export function Log({ path }: { path: string[] }) {
  const o = useOverview();
  const [date, setDateState] = useState(() => selectedDate ?? toISODate(new Date()));
  const setDate = (d: string) => {
    selectedDate = d;
    setDateState(d);
  };
  if (!o) return null;
  const entry = ENTRIES.find((e) => e === path[0]);
  const day: DayLog = o.days.find((d) => d.date === date) ?? { date };
  const rides = o.rides.filter((r) => r.date === date);
  const isToday = date === o.today;
  const close = () => go('log');

  if (entry) {
    return (
      <EntryPanel title={ENTRY_TITLE[entry]} dateLabel={isToday ? 'Today' : DAY_FMT.format(parseISODate(date))} onClose={close}>
        {entry === 'weight' && <WeightEntry day={day} onDone={close} o={o} />}
        {entry === 'kcal' && <AmountEntry day={day} field="kcal" unit="kcal" chips={[100, 250, 500]} target={isToday ? o.kcalToday : undefined} meals={o.settings.meals ?? []} onDone={close} />}
        {entry === 'protein' && <AmountEntry day={day} field="proteinG" unit="g" chips={[20, 30, 40]} target={isToday ? o.macros?.proteinG : undefined} meals={o.settings.meals ?? []} onDone={close} />}
        {entry === 'ride' && <RideEntry date={date} o={o} onDone={close} />}
      </EntryPanel>
    );
  }

  const rideMin = rides.reduce((s, r) => s + r.minutes, 0);

  return (
    <div className="screen">
      <Header eyebrow="Tap to log" title="Log" />
      <div className="between">
        <button className="icon-btn" type="button" aria-label="Previous day" onClick={() => setDate(shift(date, -1))}><ChevronLeft /></button>
        <div className="h3">{isToday ? 'Today' : DAY_FMT.format(parseISODate(date))}</div>
        <button className="icon-btn" type="button" aria-label="Next day" disabled={isToday} style={isToday ? { opacity: 0.3 } : undefined} onClick={() => setDate(shift(date, 1))}>
          <ChevronRight />
        </button>
      </div>

      <div className="grid2">
        <Tile to="log/weight" icon={<Scale />} label="Weight" value={day.weightKg !== undefined ? `${day.weightKg}` : undefined} unit="kg" />
        <Tile
          to="log/kcal"
          icon={<Flame />}
          label="Calories"
          value={day.kcal !== undefined ? fmtInt(day.kcal) : undefined}
          unit={isToday && o.kcalToday ? `/ ${fmtInt(o.kcalToday)}` : 'kcal'}
          pct={isToday && o.kcalToday && day.kcal ? day.kcal / o.kcalToday : undefined}
        />
        <Tile
          to="log/protein"
          icon={<Drumstick />}
          label="Protein"
          value={day.proteinG !== undefined ? `${day.proteinG}` : undefined}
          unit={isToday && o.macros ? `/ ${o.macros.proteinG} g` : 'g'}
          pct={isToday && o.macros && day.proteinG ? day.proteinG / o.macros.proteinG : undefined}
        />
        <Tile to="log/ride" icon={<Bike />} label="Ride" value={rideMin ? `${rideMin}` : undefined} unit="min" />
      </div>

      {rides.length > 0 && (
        <>
          <div className="eyebrow">Rides</div>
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
        </>
      )}
    </div>
  );
}

const ENTRY_TITLE: Record<Entry, string> = { weight: 'Weight', kcal: 'Calories', protein: 'Protein', ride: 'Ride' };

function Tile(props: { to: string; icon: ReactNode; label: string; value?: string; unit: string; pct?: number }) {
  return (
    <a className="card tile" href={href(props.to)}>
      <div className="between">
        <span className="eyebrow">{props.label}</span>
        <span className="tile-icon" aria-hidden="true">{props.icon}</span>
      </div>
      <div className="tile-value num">
        {props.value ?? <span className="muted">+</span>}
        {props.value && <span className="muted small"> {props.unit}</span>}
      </div>
      {props.pct !== undefined && (
        <div className="bar" style={{ height: 4 }}><i style={{ width: `${Math.min(100, props.pct * 100)}%` }} /></div>
      )}
    </a>
  );
}

function EntryPanel(props: { title: string; dateLabel: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="screen">
      <div className="between">
        <div>
          <div className="eyebrow">{props.dateLabel}</div>
          <h1 className="title">{props.title}</h1>
        </div>
        <button className="icon-btn" type="button" aria-label="Close" onClick={props.onClose}><X /></button>
      </div>
      {props.children}
    </div>
  );
}

/** Big auto-focused numeric field. */
function BigInput(props: { value: string; onChange: (v: string) => void; label: string; unit: string; decimal?: boolean; onEnter: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <label className="big-input">
      <input
        ref={ref}
        type="text"
        inputMode={props.decimal ? 'decimal' : 'numeric'}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-label={props.label}
        placeholder="0"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && props.onEnter()}
      />
      <span>{props.unit}</span>
    </label>
  );
}

const parseNum = (s: string): number | undefined => {
  const t = s.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

function WeightEntry({ day, o, onDone }: { day: DayLog; o: Overview; onDone: () => void }) {
  const [text, setText] = useState(day.weightKg !== undefined ? String(day.weightKg) : '');
  const v = parseNum(text);
  const save = async () => {
    if (v === undefined || v <= 0) return;
    await repo.upsertDay(day.date, { weightKg: v });
    onDone();
  };
  return (
    <>
      <BigInput label="Weight in kg" unit="kg" decimal value={text} onChange={setText} onEnter={save} />
      {o.trendKg !== undefined && <div className="small muted num">Trend {o.trendKg.toFixed(1)}&nbsp;kg</div>}
      <button className="btn primary block" type="button" disabled={v === undefined || v <= 0} onClick={save}>Save weight</button>
      {day.weightKg !== undefined && (
        <button className="btn ghost block" type="button" onClick={async () => { await repo.upsertDay(day.date, { weightKg: undefined }); onDone(); }}>
          Clear weight
        </button>
      )}
    </>
  );
}

function AmountEntry(props: { day: DayLog; field: 'kcal' | 'proteinG'; unit: string; chips: number[]; target?: number; meals: SavedMeal[]; onDone: () => void }) {
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [text, setText] = useState('');
  const current = props.day[props.field];
  const v = parseNum(text);
  const result = v === undefined ? current : mode === 'add' ? (current ?? 0) + v : v;

  const save = async () => {
    if (v === undefined || v < 0) return;
    await repo.upsertDay(props.day.date, { [props.field]: result });
    props.onDone();
  };

  return (
    <>
      <Segmented<'add' | 'set'>
        label="Entry mode"
        value={mode}
        onChange={setMode}
        options={[{ value: 'add', label: 'Add to total' }, { value: 'set', label: 'Set total' }]}
      />
      <MealChips day={props.day} meals={props.meals} />
      <BigInput label={mode === 'add' ? `Add ${props.unit}` : `Total ${props.unit}`} unit={props.unit} value={text} onChange={setText} onEnter={save} />
      {mode === 'add' && (
        <div className="row" style={{ gap: 8 }}>
          {props.chips.map((c) => (
            <button key={c} type="button" className="btn secondary sm grow" onClick={() => setText(String((v ?? 0) + c))}>+{c}</button>
          ))}
        </div>
      )}
      <div className="small muted num">
        {current !== undefined ? `${fmtInt(current)} ${props.unit} logged` : 'Nothing logged yet'}
        {v !== undefined && result !== undefined ? ` → ${fmtInt(result)} ${props.unit}` : ''}
        {props.target !== undefined ? ` · target ${fmtInt(props.target)}` : ''}
      </div>
      <button className="btn primary block" type="button" disabled={v === undefined} onClick={save}>
        {mode === 'add' ? 'Add' : 'Save total'}
      </button>
      <SaveMeal field={props.field} amount={v} />
    </>
  );
}

/** One-tap saved meals: adds both kcal and protein, with a short confirmation and undo. */
function MealChips({ day, meals }: { day: DayLog; meals: SavedMeal[] }) {
  const [note, setNote] = useState<{ text: string; undo?: () => void; key: number } | null>(null);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(id);
  }, [note]);
  if (meals.length === 0) return null;

  const add = async (m: SavedMeal) => {
    const prev = { kcal: day.kcal, proteinG: day.proteinG };
    const logged = await repo.logMeal(day.date, m.id);
    if (!logged) return;
    setNote({
      key: Date.now(),
      text: `Added ${logged.name} · +${fmtInt(logged.kcal)} kcal · +${fmtInt(logged.proteinG)} g`,
      undo: () => {
        void repo.upsertDay(day.date, prev);
        setNote({ key: Date.now(), text: `Removed ${logged.name}` });
      },
    });
  };

  return (
    <>
      <div className="hscroll meal-row" role="group" aria-label="Saved meals">
        {meals.map((m) => (
          <button key={m.id} type="button" className="meal-chip" onClick={() => void add(m)} aria-label={`Add ${m.name}: ${m.kcal} kcal, ${m.proteinG} grams protein`}>
            <span className="meal-chip-name">{m.name}</span>
            <span className="meal-chip-sub num">{fmtInt(m.kcal)} kcal · {fmtInt(m.proteinG)} g</span>
          </button>
        ))}
      </div>
      {note && (
        <div key={note.key} className="meal-toast" role="status">
          <span className="grow">{note.text}</span>
          {note.undo && <button type="button" className="btn ghost sm" onClick={note.undo}>Undo</button>}
        </div>
      )}
    </>
  );
}

/** "+ Save as meal": inline form, prefilled with the amount being entered. */
function SaveMeal({ field, amount }: { field: 'kcal' | 'proteinG'; amount: number | undefined }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) nameRef.current?.focus();
  }, [open]);

  const openForm = () => {
    const a = amount !== undefined && amount > 0 ? String(amount) : '';
    setName('');
    setKcal(field === 'kcal' ? a : '');
    setProtein(field === 'proteinG' ? a : '');
    setSaved(null);
    setOpen(true);
  };
  const k = parseNum(kcal);
  const p = parseNum(protein);
  const valid = name.trim() !== '' && (k ?? 0) >= 0 && (p ?? 0) >= 0 && ((k ?? 0) > 0 || (p ?? 0) > 0);
  const submit = async () => {
    if (!valid) return;
    await repo.addMeal({ name, kcal: k ?? 0, proteinG: p ?? 0 });
    setSaved(name.trim());
    setOpen(false);
  };

  if (!open) {
    return (
      <button type="button" className="btn ghost block meal-save-btn" onClick={openForm}>
        <BookmarkPlus aria-hidden="true" size={18} />
        {saved ? `Saved “${saved}” · save another` : 'Save as meal'}
      </button>
    );
  }
  return (
    <form className="card meal-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="eyebrow">Save as meal</div>
      <label className="field">
        <span>Name</span>
        <input ref={nameRef} className="input text" type="text" autoComplete="off" placeholder="e.g. Oats + whey" value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Calories</span>
          <input className="input" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        </label>
        <label className="field">
          <span>Protein g</span>
          <input className="input" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={protein} onChange={(e) => setProtein(e.target.value)} />
        </label>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn secondary sm grow" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="btn primary sm grow" disabled={!valid}>Save meal</button>
      </div>
    </form>
  );
}

function RideEntry({ date, o, onDone }: { date: string; o: Overview; onDone: () => void }) {
  const [type, setType] = useState<RideType>(o.ride.kind === 'key' ? o.ride.keyType ?? 'tempo' : o.ride.kind === 'easy' ? 'easy' : 'z2');
  const [text, setText] = useState(String(o.ride.minutes));
  const minutes = parseNum(text);
  const save = async () => {
    if (!minutes || minutes <= 0) return;
    await repo.logRide({ date, type, minutes: Math.round(minutes) });
    onDone();
  };
  return (
    <>
      <Segmented label="Ride type" options={RIDE_TYPES} value={type} onChange={setType} />
      <BigInput label="Ride minutes" unit="min" value={text} onChange={setText} onEnter={save} />
      <div className="row" style={{ gap: 8 }}>
        {[45, 60, 75, 90].map((m) => (
          <button key={m} type="button" className="btn secondary sm grow" onClick={() => setText(String(m))}>{m}</button>
        ))}
      </div>
      <button className="btn primary block" type="button" disabled={!minutes} onClick={save}>Log {RIDE_LABEL[type]} ride</button>
      {type !== 'other' && (
        <button className="btn ghost block" type="button" onClick={() => go(ridePath(type, type === 'z2' || type === 'easy' ? minutes : undefined))}>
          <Timer aria-hidden="true" size={18} />
          Use timer{type === 'tempo' ? ' · Tempo 3×12' : type === 'vo2' ? ' · VO2 5×4' : minutes ? ` · ${Math.round(minutes)} min` : ''}
        </button>
      )}
    </>
  );
}
