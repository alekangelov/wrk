import {
  ArrowDown, ArrowUp, Bike, Check, ChevronDown, ClipboardList, ChevronRight, ChevronsUpDown, Copy, Database, Dumbbell, Link, ListOrdered, Plus, RotateCcw, Target, Trash2,
  Utensils, X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { importData, parseBackup } from '../db/backup';
import { exportBackupFile } from '../db/exportFile';
import { estMinutes, exposuresFor, isFinished, supersetLabels, unitOf } from '../db/derive';
import { bestE1rm } from '../domain/e1rm';
import { convert, type Unit } from '../domain/units';
import type { AppSettings, Exercise, LiftGoal, SessionTemplate, TemplateItem } from '../db/schema';
import type { ExerciseKind, Muscle, Phase, ProgressionType } from '../domain/types';
import { toISODate } from '../domain/week';
import { go } from '../router';
import { db, repo, useExercises, useSettings, useTemplates } from '../store';
import { Card, Empty, Header, LinkRow, NumInput, Segmented, TextInput, Toggle, UnitToggle, fmt1 } from '../ui/kit';
import '../ui/settings.css';
import '../ui/goals.css';
import { fmtDay, goalStatus } from './insights';
import { useOverview } from './overview';
import { Soup } from 'lucide-react';
import { SavedMeals } from './SavedMeals';

export function Settings({ path }: { path: string[] }) {
  const [section, id] = path;
  switch (section) {
    case 'sessions': return id ? <SessionEditor id={id} /> : <Sessions />;
    case 'queue': return <QueueEditor />;
    case 'exercises': return id ? <ExerciseEditor id={id} /> : <Exercises />;
    case 'cycling': return <Cycling />;
    case 'nutrition': return <Nutrition />;
    case 'meals': return <SavedMeals />;
    case 'data': return <Data />;
    case 'goals': return <GoalsEditor />;
    case 'shortcuts': return <ShortcutsHelp />;
    default: return <SettingsHome />;
  }
}

/* ---------------- building blocks ---------------- */

/** Grouped list: optional caption above, flush card, optional footnote below. */
function Group(props: { title?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="s-group">
      {props.title && <div className="eyebrow s-cap">{props.title}</div>}
      <Card flush>{props.children}</Card>
      {props.footer && <div className="s-foot">{props.footer}</div>}
    </div>
  );
}

/** iOS settings row: label (and optional subtitle) left, control right. */
function Row(props: { label: ReactNode; sub?: ReactNode; children?: ReactNode; htmlFor?: string }) {
  return (
    <div className="list-row s-row">
      <div className="grow">
        {props.htmlFor ? <label htmlFor={props.htmlFor}>{props.label}</label> : <div>{props.label}</div>}
        {props.sub && <div className="s-sub">{props.sub}</div>}
      </div>
      {props.children}
    </div>
  );
}

/** Number input sitting at the right of a row, with an optional unit suffix. */
function RowNum(props: { label: string; value: number; onCommit: (v: number | undefined) => void; unit?: string; decimal?: boolean }) {
  return (
    <span className="s-num">
      <NumInput label={props.label} value={props.value} onCommit={props.onCommit} decimal={props.decimal} />
      <span className="s-unit">{props.unit}</span>
    </span>
  );
}

/** Native select hidden over a styled value, so the iOS picker opens on tap. */
function Picker(props: { label: string; value: string; display: ReactNode; onChange: (v: string) => void; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span className={`s-picker${props.className ? ` ${props.className}` : ''}`}>
      <span className="s-picker-v">{props.display}</span>
      {props.icon ?? <ChevronsUpDown className="s-picker-i" />}
      <select aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.children}
      </select>
    </span>
  );
}

/** Full-width "add" row that opens a native picker. */
function AddRow(props: { label: string; options: { value: string; label: string }[]; onPick: (v: string) => void }) {
  return (
    <div className="list-row s-add">
      <Plus size={20} />
      <span className="grow">{props.label}</span>
      <select aria-label={props.label} value="" onChange={(e) => e.target.value && props.onPick(e.target.value)}>
        <option value="">Choose…</option>
        {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function IconLabel(props: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="s-ilabel">
      <span className="s-ic">{props.icon}</span>
      {props.children}
    </span>
  );
}

const nonNegInt = (v: number | undefined) => (v === undefined ? undefined : Math.max(0, Math.round(v)));

function agoLabel(at: number | undefined): string {
  if (!at) return 'Never';
  const d = Math.floor((Date.now() - at) / 86_400_000);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
}

const goalCount = (g: AppSettings['goals']) => (g?.weight ? 1 : 0) + (g?.lifts.length ?? 0);

/* ---------------- home ---------------- */

function SettingsHome() {
  const s = useSettings();
  const templates = useTemplates();
  const exercises = useExercises();
  if (!s || !templates || !exercises) return null;
  return (
    <div className="screen">
      <Header backTo="" backLabel="Today" title="Settings" />
      <Group title="Program">
        <LinkRow to="settings/sessions" label={<IconLabel icon={<ClipboardList />}>Sessions</IconLabel>} value={templates.length} />
        <LinkRow to="settings/queue" label={<IconLabel icon={<ListOrdered />}>Queue</IconLabel>} value={s.queue.order.length} />
        <LinkRow to="settings/exercises" label={<IconLabel icon={<Dumbbell />}>Exercises</IconLabel>} value={exercises.filter((e) => !e.archived).length} />
      </Group>
      <Group title="Targets">
        <LinkRow to="settings/goals" label={<IconLabel icon={<Target />}>Goals</IconLabel>} value={goalCount(s.goals) || 'None'} />
        <LinkRow to="settings/cycling" label={<IconLabel icon={<Bike />}>Cycling</IconLabel>} value={`${Math.round((s.z2MinutesPerWeek / 60) * 10) / 10} h Z2`} />
        <LinkRow to="settings/nutrition" label={<IconLabel icon={<Utensils />}>Nutrition</IconLabel>} value={PHASES.find((p) => p.value === s.phase)?.label ?? s.phase} />
        <LinkRow to="settings/meals" label={<IconLabel icon={<Soup />}>Saved meals</IconLabel>} value={s.meals?.length || 'None'} />
      </Group>
      <Group title="Data">
        <LinkRow to="settings/data" label={<IconLabel icon={<Database />}>Backup & data</IconLabel>} value={<span className={s.lastBackupAt ? '' : 'warn-text'}>{agoLabel(s.lastBackupAt)}</span>} />
        <LinkRow to="settings/shortcuts" label={<IconLabel icon={<Link />}>Shortcuts</IconLabel>} value="Auto-log" />
      </Group>
    </div>
  );
}

/* ---------------- sessions ---------------- */

function Sessions() {
  const templates = useTemplates();
  const s = useSettings();
  if (!templates || !s) return null;
  const create = async () => go(`settings/sessions/${await repo.createTemplate('New session')}`);
  const order = s.queue.order;
  const queued = order.map((id) => templates.find((t) => t.id === id)).filter((t) => t !== undefined);
  const others = templates.filter((t) => !order.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  const row = (t: SessionTemplate) => (
    <LinkRow key={t.id} to={`settings/sessions/${t.id}`} label={t.name} value={`${t.items.length} ex · ~${estMinutes(t.items)} min`} />
  );
  return (
    <div className="screen">
      <Header
        backTo="settings"
        backLabel="Settings"
        title="Sessions"
        right={<button className="icon-btn" type="button" aria-label="New session" onClick={create}><Plus /></button>}
      />
      {templates.length === 0 && <Card><Empty title="No sessions" text="Tap + to create one." /></Card>}
      {queued.length > 0 && <Group title="In queue">{queued.map(row)}</Group>}
      {others.length > 0 && <Group title="Not in queue" footer="Only queued sessions come up on Today. Add them under Queue.">{others.map(row)}</Group>}
    </div>
  );
}

const GROUPS = ['', 'A', 'B', 'C', 'D'];

/** Read-modify-write against the DB so quick successive edits never overwrite each other. */
const editTemplate = (id: string, fn: (x: SessionTemplate) => void) =>
  db.transaction('rw', db.templates, async () => {
    const cur = await db.templates.get(id);
    if (!cur) return;
    fn(cur);
    await db.templates.put(cur);
  });

function SessionEditor({ id }: { id: string }) {
  const t = useLiveTemplate(id);
  const exercises = useExercises();
  const s = useSettings();
  if (t === null) return <div className="screen"><Header backTo="settings/sessions" backLabel="Sessions" title="Not found" /></div>;
  if (!t || !exercises || !s) return null;

  const active = exercises.filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const labels = supersetLabels(t.items);
  const save = (fn: (x: SessionTemplate) => void) => editTemplate(t.id, fn);
  const setItem = (i: number, patch: Partial<TemplateItem>) =>
    save((x) => {
      if (!x.items[i]) return;
      const item = { ...x.items[i], ...patch };
      if (!item.group) delete item.group;
      if (item.repMax < item.repMin) {
        // Whichever bound was edited wins.
        if ('repMax' in patch) item.repMin = item.repMax;
        else item.repMax = item.repMin;
      }
      x.items[i] = item;
    });
  const move = (i: number, d: -1 | 1) =>
    save((x) => {
      const j = i + d;
      if (j < 0 || j >= x.items.length) return;
      [x.items[i], x.items[j]] = [x.items[j]!, x.items[i]!];
    });
  const add = (exerciseId: string) =>
    save((x) => {
      x.items.push({ exerciseId, sets: 3, repMin: 8, repMax: 12, restSec: 90 });
    });

  const remove = async () => {
    if (s.queue.order.includes(t.id)) {
      window.alert(`${t.name} is in the queue. Remove it from the queue first.`);
      return;
    }
    if (!window.confirm(`Delete ${t.name}?`)) return;
    await repo.deleteTemplate(t.id);
    go('settings/sessions');
  };

  /** Options for an item's picker: active exercises, plus the current one if it's archived. */
  const optionsFor = (exerciseId: string): Exercise[] => {
    const cur = byId.get(exerciseId);
    return cur && cur.archived ? [cur, ...active] : active;
  };

  return (
    <div className="screen">
      <Header backTo="settings/sessions" backLabel="Sessions" eyebrow={`${t.items.length} exercises · ~${estMinutes(t.items)} min`} title={t.name} />
      <Group>
        <Row label="Name">
          <span className="s-text"><TextInput label="Session name" value={t.name} onCommit={(name) => save((x) => { x.name = name; })} /></span>
        </Row>
        <Row label="Leg day" sub={`Blocks key rides for ${s.minHoursAfterLegs} h after`}>
          <Toggle label="Leg day" checked={t.legDay} onChange={(v) => save((x) => { x.legDay = v; })} />
        </Row>
      </Group>

      <div className="eyebrow s-cap">Exercises</div>
      {t.items.length === 0 && <Card><Empty title="No exercises yet" text="Add the first one below." /></Card>}

      {t.items.map((item, i) => {
        const ex = byId.get(item.exerciseId);
        return (
          <Card key={`${i}-${item.exerciseId}`} className="s-ex">
            <div className="s-ex-head">
              {labels[i] && <span className="tag">{labels[i]}</span>}
              <Picker
                className="s-ex-name"
                label={`Exercise ${i + 1}`}
                value={item.exerciseId}
                display={<>{ex?.name ?? 'Unknown exercise'}{ex?.archived && <span className="muted"> · archived</span>}</>}
                icon={<ChevronDown className="s-picker-i" />}
                onChange={(v) => setItem(i, { exerciseId: v })}
              >
                {!ex && <option value={item.exerciseId}>Unknown exercise</option>}
                {optionsFor(item.exerciseId).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Picker>
              <div className="s-ex-actions">
                <button className="icon-btn plain" type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
                <button className="icon-btn plain" type="button" aria-label="Move down" disabled={i === t.items.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
                <button className="icon-btn plain s-del" type="button" aria-label={`Remove ${ex?.name ?? 'exercise'}`} onClick={() => save((x) => { x.items.splice(i, 1); })}><Trash2 /></button>
              </div>
            </div>
            <div className="s-ex-grid">
              <label><span>Sets</span><NumInput center label="Sets" value={item.sets} onCommit={(v) => v && v > 0 && setItem(i, { sets: Math.round(v) })} /></label>
              <label><span>Min reps</span><NumInput center label="Minimum reps" value={item.repMin} onCommit={(v) => v && v > 0 && setItem(i, { repMin: Math.round(v) })} /></label>
              <label><span>Max reps</span><NumInput center label="Maximum reps" value={item.repMax} onCommit={(v) => v && v > 0 && setItem(i, { repMax: Math.round(v) })} /></label>
              <label><span>Rest s</span><NumInput center label="Rest in seconds" value={item.restSec} onCommit={(v) => v !== undefined && setItem(i, { restSec: nonNegInt(v)! })} /></label>
            </div>
            <div className="s-ex-ss">
              <span>Superset</span>
              <Segmented<string>
                label="Superset group"
                value={item.group ?? ''}
                onChange={(g) => setItem(i, { group: g || undefined })}
                options={GROUPS.map((g) => ({ value: g, label: g || 'None' }))}
              />
            </div>
          </Card>
        );
      })}

      <Group footer="Give neighbouring exercises the same superset letter to alternate between them.">
        <AddRow label="Add exercise" options={active.map((e) => ({ value: e.id, label: e.name }))} onPick={add} />
      </Group>

      <Group>
        <button className="list-row s-action" type="button" onClick={async () => { const c = await repo.duplicateTemplate(t.id); if (c) go(`settings/sessions/${c}`); }}>
          <Copy size={20} /> <span className="grow">Duplicate session</span>
        </button>
        <button className="list-row s-action danger-text" type="button" onClick={remove}>
          <Trash2 size={20} /> <span className="grow">Delete session</span>
        </button>
      </Group>
    </div>
  );
}

/** undefined = loading, null = not found. */
function useLiveTemplate(id: string): SessionTemplate | null | undefined {
  const templates = useTemplates();
  if (!templates) return undefined;
  return templates.find((t) => t.id === id) ?? null;
}

/* ---------------- queue ---------------- */

/** Edits the queue against fresh DB state; fn gets order + index of the next session and returns new ones. */
const editQueue = (fn: (order: string[], next: number) => { order: string[]; next: number } | undefined) =>
  db.transaction('rw', db.settings, async () => {
    const s = await db.settings.get('main');
    if (!s) return;
    const { order, pointer } = s.queue;
    const r = fn([...order], order.length ? pointer % order.length : 0);
    if (!r) return;
    const pointerNext = r.order.length ? Math.max(0, Math.min(r.next, r.order.length - 1)) : 0;
    await db.settings.update('main', { queue: { order: r.order, pointer: pointerNext } });
  });

function QueueEditor() {
  const s = useSettings();
  const templates = useTemplates();
  if (!s || !templates) return null;
  const { order, pointer } = s.queue;
  const nextIdx = order.length ? pointer % order.length : -1;
  const name = (id: string) => templates.find((t) => t.id === id)?.name ?? 'Missing session';

  const move = (i: number, d: -1 | 1) =>
    editQueue((o, n) => {
      const j = i + d;
      if (j < 0 || j >= o.length) return undefined;
      [o[i], o[j]] = [o[j]!, o[i]!];
      return { order: o, next: n === i ? j : n === j ? i : n };
    });
  const remove = (i: number) =>
    editQueue((o, n) => {
      o.splice(i, 1);
      const next = i < n ? n - 1 : n;
      return { order: o, next: next >= o.length ? 0 : next };
    });
  const makeNext = (i: number) => editQueue((o) => ({ order: o, next: i }));
  const append = (id: string) => editQueue((o, n) => (o.includes(id) ? undefined : { order: [...o, id], next: n }));
  const notQueued = templates.filter((t) => !order.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Rotation" title="Queue" />
      <Group footer="Finishing the next session moves the queue on. Tap a session to make it next.">
        {order.length === 0 && <div className="list-row"><Empty title="Empty queue" text="Add sessions below." /></div>}
        {order.map((id, i) => {
          const isNext = i === nextIdx;
          return (
            <div key={`${id}-${i}`} className="list-row s-q">
              <span className="s-q-n num">{i + 1}</span>
              <button className="s-q-main" type="button" disabled={isNext} aria-label={isNext ? `${name(id)}, up next` : `Make ${name(id)} next`} onClick={() => makeNext(i)}>
                <span className="s-q-name">{name(id)}</span>
                {isNext ? <span className="chip solid">Next</span> : <span className="s-q-hint">Make next</span>}
              </button>
              <button className="icon-btn plain" type="button" aria-label={`Move ${name(id)} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
              <button className="icon-btn plain" type="button" aria-label={`Move ${name(id)} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
              <button className="icon-btn plain s-del" type="button" aria-label={`Remove ${name(id)} from queue`} onClick={() => remove(i)}><Trash2 /></button>
            </div>
          );
        })}
      </Group>
      {notQueued.length > 0 && (
        <Group>
          <AddRow label="Add to queue" options={notQueued.map((t) => ({ value: t.id, label: t.name }))} onPick={append} />
        </Group>
      )}
    </div>
  );
}

/* ---------------- exercises ---------------- */

function Exercises() {
  const exercises = useExercises();
  if (!exercises) return null;
  const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name);
  const active = exercises.filter((e) => !e.archived).sort(byName);
  const archived = exercises.filter((e) => e.archived).sort(byName);
  const create = async () => go(`settings/exercises/${await repo.createExercise('New exercise')}`);
  const row = (e: Exercise) => (
    <LinkRow key={e.id} to={`settings/exercises/${e.id}`} label={e.name} value={`${KIND_SHORT[e.kind]} · +${e.increment} ${unitOf(e)}`} />
  );
  return (
    <div className="screen">
      <Header
        backTo="settings"
        backLabel="Settings"
        title="Exercises"
        right={<button className="icon-btn" type="button" aria-label="New exercise" onClick={create}><Plus /></button>}
      />
      {active.length > 0 ? <Group title={`Active · ${active.length}`}>{active.map(row)}</Group> : <Card><Empty title="No exercises" text="Tap + to create one." /></Card>}
      {archived.length > 0 && <Group title={`Archived · ${archived.length}`}>{archived.map(row)}</Group>}
    </div>
  );
}

const KINDS: { value: ExerciseKind; label: string }[] = [
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'cable', label: 'Cable' },
  { value: 'machine', label: 'Machine' },
  { value: 'bodyweight-loaded', label: 'Bodyweight + load' },
  { value: 'bodyweight', label: 'Bodyweight' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label])) as Record<ExerciseKind, string>;
const KIND_SHORT: Record<ExerciseKind, string> = { ...KIND_LABEL, 'bodyweight-loaded': 'Loaded BW', bodyweight: 'BW' };
const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'rear-delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];

/** Read-modify-write against the DB so quick successive edits never overwrite each other. */
const editExercise = (id: string, fn: (x: Exercise) => void) =>
  db.transaction('rw', db.exercises, async () => {
    const cur = await db.exercises.get(id);
    if (!cur) return;
    fn(cur);
    await db.exercises.put(cur);
  });

function ExerciseEditor({ id }: { id: string }) {
  const exercises = useExercises();
  const templates = useTemplates();
  if (!exercises || !templates) return null;
  const e = exercises.find((x) => x.id === id);
  if (!e) return <div className="screen"><Header backTo="settings/exercises" backLabel="Exercises" title="Not found" /></div>;
  const save = (patch: Partial<Exercise>) => editExercise(e.id, (x) => Object.assign(x, patch));
  const unit = unitOf(e);
  const usedIn = templates.filter((t) => t.items.some((it) => it.exerciseId === e.id)).map((t) => t.name);
  return (
    <div className="screen">
      <Header backTo="settings/exercises" backLabel="Exercises" eyebrow={e.archived ? 'Archived' : KIND_LABEL[e.kind]} title={e.name} />
      <Group>
        <Row label="Name">
          <span className="s-text"><TextInput label="Exercise name" value={e.name} onCommit={(name) => save({ name })} /></span>
        </Row>
        <Row label="Type">
          <Picker label="Exercise type" value={e.kind} display={KIND_LABEL[e.kind]} onChange={(v) => save({ kind: v as ExerciseKind })}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Picker>
        </Row>
        <Row label="Unit">
          <UnitToggle label="Weight unit" unit={unit} onChange={(u: Unit) => repo.setExerciseUnit(e.id, u)} />
        </Row>
        <Row label="Weight step" sub="Added each time you progress">
          <RowNum decimal label={`Weight increment in ${unit}`} value={e.increment} unit={unit} onCommit={(v) => v && v > 0 && save({ increment: v })} />
        </Row>
      </Group>

      <Group title="Progression" footer={e.progression === 'double' ? 'Add reps until every set hits the top of the range, then add weight.' : 'Add weight once every set hits the minimum reps.'}>
        <div className="s-pad">
          <Segmented<ProgressionType>
            label="Progression type"
            value={e.progression}
            onChange={(progression) => save({ progression })}
            options={[{ value: 'double', label: 'Rep range' }, { value: 'fixed', label: 'Fixed reps' }]}
          />
        </div>
      </Group>

      <div className="s-group">
        <div className="eyebrow s-cap">Muscles</div>
        <Card>
          <div className="s-chips">
            {MUSCLES.map((m) => {
              const on = e.muscles.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  className="chip chip-btn"
                  aria-pressed={on}
                  onClick={() => editExercise(e.id, (x) => { x.muscles = x.muscles.includes(m) ? x.muscles.filter((y) => y !== m) : [...x.muscles, m]; })}
                >
                  {m.replace('-', ' ')}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <Group footer={usedIn.length ? `Used in ${usedIn.join(', ')}.` : 'Not used in any session.'}>
        <Row label="Archived" sub="Hidden from pickers, history kept">
          <Toggle label="Archived" checked={e.archived} onChange={(archived) => save({ archived })} />
        </Row>
      </Group>
    </div>
  );
}

/* ---------------- targets ---------------- */

function Cycling() {
  const s = useSettings();
  if (!s) return null;
  const set = (k: 'z2MinutesPerWeek' | 'keyRidesPerWeek' | 'minHoursAfterLegs') => (v: number | undefined) => {
    const n = nonNegInt(v);
    if (n !== undefined) void repo.updateSettings({ [k]: n });
  };
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Targets" title="Cycling" />
      <Group footer="Key rides alternate tempo (3×12) and VO2 (5×4) based on the last one you logged.">
        <Row label="Zone 2 per week" sub={`${Math.round((s.z2MinutesPerWeek / 60) * 10) / 10} hours`}>
          <RowNum label="Z2 minutes per week" value={s.z2MinutesPerWeek} unit="min" onCommit={set('z2MinutesPerWeek')} />
        </Row>
        <Row label="Key rides per week">
          <RowNum label="Key rides per week" value={s.keyRidesPerWeek} onCommit={set('keyRidesPerWeek')} />
        </Row>
        <Row label="Rest after leg day" sub="Before a key ride">
          <RowNum label="Minimum hours after leg day" value={s.minHoursAfterLegs} unit="h" onCommit={set('minHoursAfterLegs')} />
        </Row>
      </Group>
    </div>
  );
}

const PHASES: { value: Phase; label: string }[] = [
  { value: 'cut', label: 'Cut' },
  { value: 'maintain', label: 'Maintain' },
  { value: 'bulk', label: 'Bulk' },
];

function Nutrition() {
  const s = useSettings();
  if (!s) return null;
  const setNum = (k: 'proteinGPerKg' | 'fatGPerKg') => (v: number | undefined) => {
    if (v !== undefined && v >= 0) void repo.updateSettings({ [k]: v });
  };
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Targets" title="Nutrition" />
      <Group title="Phase" footer="Cut = TDEE − 400 kcal, bulk = TDEE + 250. On a cut, lifts hold their load instead of progressing. Key-ride days get +250 kcal.">
        <div className="s-pad">
          <Segmented<Phase> label="Phase" value={s.phase} onChange={(phase) => phase !== s.phase && repo.updateSettings({ phase, phaseStart: toISODate(new Date()) })} options={PHASES} />
        </div>
        <Row label="Started" htmlFor="phase-start">
          <input
            id="phase-start"
            className="input s-date"
            type="date"
            value={s.phaseStart}
            max={toISODate(new Date())}
            onChange={(e) => e.target.value && repo.updateSettings({ phaseStart: e.target.value })}
          />
        </Row>
      </Group>
      <Group title="Macros" footer="Per kg of body weight. Carbs fill the rest.">
        <Row label="Protein">
          <RowNum decimal label="Protein grams per kg" value={s.proteinGPerKg} unit="g/kg" onCommit={setNum('proteinGPerKg')} />
        </Row>
        <Row label="Fat">
          <RowNum decimal label="Fat grams per kg" value={s.fatGPerKg} unit="g/kg" onCommit={setNum('fatGPerKg')} />
        </Row>
      </Group>
    </div>
  );
}

/* ---------------- data ---------------- */

/** Shows viewport numbers so layout bugs on iOS can be diagnosed from a screenshot. */
function ViewportDebug() {
  const probe = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<string[]>([]);
  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const root = getComputedStyle(document.documentElement);
    setInfo([
      `screen ${screen.width}×${screen.height}`,
      `inner ${innerWidth}×${innerHeight}`,
      `visual ${Math.round(visualViewport?.height ?? 0)}`,
      `safe top ${cs.paddingTop} bottom ${cs.paddingBottom}`,
      `vp-gap ${root.getPropertyValue('--vp-gap') || '0'}`,
      `standalone ${matchMedia('(display-mode: standalone)').matches}`,
    ]);
  }, []);
  return (
    <details className="s-diag">
      <summary>Diagnostics <ChevronRight size={16} /></summary>
      <div ref={probe} style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', position: 'absolute', visibility: 'hidden' }} />
      <div className="tiny muted num">{info.join(' · ')}</div>
    </details>
  );
}

function Data() {
  const s = useSettings();
  const [persisted, setPersisted] = useState<boolean | undefined>();
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>();
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  if (!s) return null;

  const doExport = async () => {
    try {
      if (await exportBackupFile(db)) setMsg({ text: 'Backup exported.' });
    } catch (e) {
      setMsg({ text: `Export failed: ${(e as Error).message}`, bad: true });
    }
  };

  const doImport = async (f: File) => {
    try {
      const backup = parseBackup(await f.text());
      if (!window.confirm('Replace ALL current data with this backup?')) return;
      await importData(db, backup);
      setMsg({ text: 'Backup restored.' });
    } catch (e) {
      setMsg({ text: `Import failed: ${(e as Error).message}. Nothing was changed.`, bad: true });
    }
  };

  const wipe = async () => {
    if (!window.confirm('Delete ALL data and reset to the starting program?')) return;
    if (!window.confirm('Really? This cannot be undone.')) return;
    await repo.wipe();
    setMsg({ text: 'All data deleted.' });
  };

  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Backup & data" />
      <Group footer="Everything is stored only on this phone. Export a backup to Files or iCloud Drive now and then.">
        <Row label="Last backup">
          <span className={`num ${s.lastBackupAt ? 'muted' : 'warn-text'}`}>
            {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'}
          </span>
        </Row>
        <Row label="Persistent storage" sub={persisted === false ? 'iOS may clear it if unused' : undefined}>
          <span className={persisted === false ? 'warn-text' : 'muted'}>{persisted === undefined ? '…' : persisted ? 'On' : 'Not granted'}</span>
        </Row>
      </Group>
      <div className="stack">
        <button className="btn primary block" type="button" onClick={doExport}>Export backup</button>
        <button className="btn secondary block" type="button" onClick={() => fileRef.current?.click()}>Import backup</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }}
        />
        {msg && <div className={`small s-msg${msg.bad ? ' danger-text' : ''}`} role="status">{msg.text}</div>}
      </div>
      <Group footer="Walks through units, body weight, starting weights and riding targets again. Your data is kept.">
        <button className="list-row s-action" type="button" onClick={() => repo.updateSettings({ onboarded: false })}>
          <RotateCcw size={20} /> <span className="grow">Run setup again</span>
        </button>
      </Group>
      <Group>
        <button className="list-row s-action danger-text" type="button" onClick={wipe}>
          <Trash2 size={20} /> <span className="grow">Delete all data</span>
        </button>
      </Group>
      <ViewportDebug />
    </div>
  );
}

/* ---------------- goals ---------------- */

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

/** Native date input with a clear button; '' clears. */
function GoalDate(props: { id: string; value?: string; today: string; onChange: (v: string | undefined) => void; label: string }) {
  return (
    <span className="s-date-wrap">
      <input
        id={props.id}
        className="input s-date"
        type="date"
        aria-label={props.label}
        value={props.value ?? ''}
        min={props.today}
        onChange={(e) => props.onChange(e.target.value || undefined)}
      />
      {props.value && (
        <button className="icon-btn plain s-del" type="button" aria-label={`Clear ${props.label.toLowerCase()}`} onClick={() => props.onChange(undefined)}>
          <X />
        </button>
      )}
    </span>
  );
}

function GoalsEditor() {
  const o = useOverview();
  if (!o) return null;
  const goals = o.settings.goals ?? { lifts: [] };
  const today = o.today;
  const view = (key: string) => o.goals.find((g) => g.key === key);
  const finished = o.workouts.filter(isFinished);

  /** Best e1RM of the last 3 sessions, in the exercise's unit. */
  const currentE1rm = (e: Exercise): number | undefined => {
    const vals = exposuresFor(finished, e.id, unitOf(e)).slice(-3).map((x) => bestE1rm(x, e.kind)).filter((v) => v > 0);
    return vals.length ? Math.max(...vals) : undefined;
  };

  const addWeight = () => {
    const start = o.trendKg;
    const delta = o.settings.phase === 'cut' ? -5 : o.settings.phase === 'bulk' ? 4 : -2;
    const targetKg = start !== undefined ? roundTo(start + delta, 0.5) : 75;
    void repo.editGoals((g) => {
      g.weight = { targetKg, startDate: today };
      if (start !== undefined) g.weight.startKg = Math.round(start * 10) / 10;
    });
  };

  const addLift = (exerciseId: string) => {
    const e = o.exercises.get(exerciseId);
    if (!e) return;
    const unit = unitOf(e);
    const step = unit === 'lb' ? 5 : 2.5;
    const cur = currentE1rm(e);
    const basis = cur ?? (e.baseline ? e.baseline * 1.25 : undefined);
    const target = basis ? Math.max(step, roundTo(basis * 1.1, step)) : unit === 'lb' ? 135 : 60;
    void repo.addLiftGoal({ exerciseId, target, unit, startDate: today, ...(cur !== undefined ? { start: Math.round(cur * 10) / 10 } : {}) });
  };

  const editLift = (id: string, fn: (l: LiftGoal) => void) =>
    repo.editGoals((g) => {
      const l = g.lifts.find((x) => x.id === id);
      if (l) fn(l);
    });

  const active = [...o.exercises.values()].filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  const free = active.filter((e) => !goals.lifts.some((l) => l.exerciseId === e.id));
  const w = goals.weight;
  const wv = view('weight');

  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Targets" title="Goals" />

      {w ? (
        <Group
          title="Body weight"
          footer={
            <>
              {wv ? `${goalStatus(wv.e, w.date).text}. ` : ''}
              {w.startKg !== undefined ? `Started at ${w.startKg} kg${w.startDate ? ` on ${fmtDay(w.startDate)}` : ''}.` : 'Progress starts from your first weigh-in.'}
            </>
          }
        >
          <Row label="Target">
            <RowNum decimal label="Target body weight in kg" value={w.targetKg} unit="kg" onCommit={(v) => v && v >= 25 && v <= 350 && repo.editGoals((g) => { if (g.weight) g.weight.targetKg = v; })} />
          </Row>
          <Row label="Now" sub="Trend weight">
            <span className="num muted">{o.trendKg !== undefined ? `${fmt1(o.trendKg)} kg` : '–'}</span>
          </Row>
          <Row label="By" sub="Optional" htmlFor="goal-weight-date">
            <GoalDate id="goal-weight-date" label="Target date" value={w.date} today={today} onChange={(d) => repo.editGoals((g) => { if (!g.weight) return; if (d) g.weight.date = d; else delete g.weight.date; })} />
          </Row>
          {o.trendKg !== undefined && (
            <button
              className="list-row s-action"
              type="button"
              onClick={() => repo.editGoals((g) => { if (g.weight) { g.weight.startKg = Math.round(o.trendKg! * 10) / 10; g.weight.startDate = today; } })}
            >
              <RotateCcw size={20} /> <span className="grow">Restart progress from today</span>
            </button>
          )}
          <button className="list-row s-action danger-text" type="button" onClick={() => repo.editGoals((g) => { delete g.weight; })}>
            <Trash2 size={20} /> <span className="grow">Remove weight goal</span>
          </button>
        </Group>
      ) : (
        <Group title="Body weight" footer="Track a target weight with a projected date from your trend.">
          <button className="list-row s-add" type="button" onClick={addWeight}>
            <Plus size={20} /> <span className="grow">Set a weight goal</span>
          </button>
        </Group>
      )}

      <div className="eyebrow s-cap">Lifts · estimated 1RM</div>
      {goals.lifts.map((l) => {
        const e = o.exercises.get(l.exerciseId);
        const v = view(l.id);
        const unit = unitOf(e);
        const st = v ? goalStatus(v.e, l.date) : undefined;
        const options = e && e.archived ? [e, ...active] : active;
        return (
          <Card key={l.id} className="g-ed">
            <div className="s-ex-head">
              <Picker
                className="s-ex-name"
                label="Exercise"
                value={l.exerciseId}
                display={e?.name ?? 'Unknown exercise'}
                icon={<ChevronDown className="s-picker-i" />}
                onChange={(id) => {
                  const ne = o.exercises.get(id);
                  if (!ne) return;
                  const cur = currentE1rm(ne);
                  void editLift(l.id, (x) => {
                    x.exerciseId = id;
                    x.unit = unitOf(ne);
                    x.startDate = today;
                    if (cur !== undefined) x.start = Math.round(cur * 10) / 10;
                    else delete x.start;
                  });
                }}
              >
                {!e && <option value={l.exerciseId}>Unknown exercise</option>}
                {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Picker>
              <div className="s-ex-actions">
                <button className="icon-btn plain s-del" type="button" aria-label={`Remove ${e?.name ?? 'lift'} goal`} onClick={() => repo.editGoals((g) => { g.lifts = g.lifts.filter((x) => x.id !== l.id); })}>
                  <Trash2 />
                </button>
              </div>
            </div>
            <div className="g-ed-grid">
              <label>
                <span className="g-lbl">Target {unit}</span>
                <NumInput
                  center
                  decimal
                  label={`Target estimated 1RM in ${unit}`}
                  value={v?.target ?? l.target}
                  onCommit={(t) =>
                    t && t > 0 &&
                    editLift(l.id, (x) => {
                      // Store in the exercise's current unit; carry the start value across.
                      if (x.start !== undefined && (x.unit ?? 'kg') !== unit) x.start = Math.round(convert(x.start, x.unit ?? 'kg', unit) * 10) / 10;
                      x.unit = unit;
                      x.target = t;
                    })
                  }
                />
              </label>
              <div>
                <span className="g-lbl">Now</span>
                <span className="g-ro num">{v?.e.current !== undefined ? fmt1(v.e.current) : '–'}</span>
              </div>
              <label>
                <span className="g-lbl">By</span>
                <input
                  className="input"
                  type="date"
                  aria-label="Target date"
                  value={l.date ?? ''}
                  min={today}
                  onChange={(ev) => editLift(l.id, (x) => { if (ev.target.value) x.date = ev.target.value; else delete x.date; })}
                />
              </label>
            </div>
            {st && <div className={`small g-ed-status ${st.warn ? 'warn-text' : 'muted'}`}>{st.text}</div>}
          </Card>
        );
      })}
      <Group footer="e1RM is estimated from your best set each session. Projections run the last 6 weeks forward.">
        <AddRow label="Add lift goal" options={free.map((e) => ({ value: e.id, label: e.name }))} onPick={addLift} />
      </Group>
    </div>
  );
}

/* ---------------- shortcuts ---------------- */

function CopyRow(props: { label: string; path: string; base: string }) {
  const [copied, setCopied] = useState(false);
  const url = props.base + props.path;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy this link', url);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="sc-row">
      <div className="grow">
        <div>{props.label}</div>
        <div className="sc-url">{props.base}<b>{props.path}</b></div>
      </div>
      <button className="icon-btn plain" type="button" aria-label={copied ? 'Copied' : `Copy ${props.label} link`} onClick={copy}>
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  );
}

function ShortcutsHelp() {
  const base = window.location.origin + window.location.pathname;
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Auto-logging" title="Shortcuts" />
      <Group
        title="Links"
        footer="Weight replaces the day's value (kg; add &unit=lb for pounds). Calories and protein add to the day's total. Each ride link adds a ride. Combine fields in one link."
      >
        <CopyRow label="Weight" path="#/add?weight=81.2" base={base} />
        <CopyRow label="Calories" path="#/add?kcal=650" base={base} />
        <CopyRow label="Protein" path="#/add?protein=40" base={base} />
        <CopyRow label="Ride" path="#/add?ride=75&type=z2" base={base} />
        <CopyRow label="Several at once" path="#/add?weight=81.2&kcal=650&protein=40&ride=75&type=z2" base={base} />
      </Group>
      <Group
        title="Options"
        footer="On iPhone, Shortcuts opens links in Safari. A Home Screen web app keeps its own data separate from Safari, so log from the same place you use wrk."
      >
        <Row label="Ride types" sub="z2, easy, tempo, vo2, other" />
        <Row label="Date" sub="&date=YYYY-MM-DD, defaults to today" />
        <Row label="Pounds" sub="&unit=lb converts weight to kg" />
      </Group>
      <Group title="Example shortcut" footer="Run it from an automation, e.g. every morning after you weigh in.">
        <div className="s-pad small">
          1. Find Health Samples: Body Mass, latest 1<br />
          2. Text: the weight link with the sample as the number<br />
          3. Open URLs
        </div>
      </Group>
    </div>
  );
}
