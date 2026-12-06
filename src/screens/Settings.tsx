import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { exportData, importData, parseBackup } from '../db/backup';
import { estMinutes, supersetLabels, unitOf } from '../db/derive';
import type { Unit } from '../domain/units';
import type { Exercise, SessionTemplate, TemplateItem } from '../db/schema';
import type { ExerciseKind, Muscle, Phase, ProgressionType } from '../domain/types';
import { toISODate } from '../domain/week';
import { go } from '../router';
import { db, repo, useExercises, useSettings, useTemplates } from '../store';
import { Card, Empty, Field, Header, LinkRow, NumInput, Segmented, TextInput, Toggle } from '../ui/kit';

export function Settings({ path }: { path: string[] }) {
  const [section, id] = path;
  switch (section) {
    case 'sessions': return id ? <SessionEditor id={id} /> : <Sessions />;
    case 'queue': return <QueueEditor />;
    case 'exercises': return id ? <ExerciseEditor id={id} /> : <Exercises />;
    case 'cycling': return <Cycling />;
    case 'nutrition': return <Nutrition />;
    case 'data': return <Data />;
    default: return <SettingsHome />;
  }
}

function SettingsHome() {
  const s = useSettings();
  const templates = useTemplates();
  const exercises = useExercises();
  if (!s || !templates || !exercises) return null;
  return (
    <div className="screen">
      <Header backTo="" backLabel="Today" title="Settings" />
      <div className="eyebrow">Program</div>
      <Card flush>
        <LinkRow to="settings/sessions" label="Sessions" value={templates.length} />
        <LinkRow to="settings/queue" label="Queue" value={s.queue.order.length} />
        <LinkRow to="settings/exercises" label="Exercises" value={exercises.filter((e) => !e.archived).length} />
      </Card>
      <div className="eyebrow">Targets</div>
      <Card flush>
        <LinkRow to="settings/cycling" label="Cycling" value={`${Math.round(s.z2MinutesPerWeek / 60)} h Z2`} />
        <LinkRow to="settings/nutrition" label="Nutrition" value={s.phase[0]!.toUpperCase() + s.phase.slice(1)} />
      </Card>
      <div className="eyebrow">Data</div>
      <Card flush>
        <LinkRow to="settings/data" label="Backup & data" value={s.lastBackupAt ? `${Math.floor((Date.now() - s.lastBackupAt) / 86_400_000)} d ago` : 'never'} />
      </Card>
    </div>
  );
}

/* ---------------- sessions ---------------- */

function Sessions() {
  const templates = useTemplates();
  const s = useSettings();
  if (!templates || !s) return null;
  const create = async () => go(`settings/sessions/${await repo.createTemplate('New session')}`);
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Sessions" />
      <Card flush>
        {templates.map((t) => (
          <LinkRow key={t.id} to={`settings/sessions/${t.id}`} label={t.name} value={`${t.items.length} ex${s.queue.order.includes(t.id) ? '' : ' · not queued'}`} />
        ))}
      </Card>
      <button className="btn secondary block" type="button" onClick={create}><Plus size={18} /> New session</button>
    </div>
  );
}

const GROUPS = ['', 'A', 'B', 'C', 'D'];

function SessionEditor({ id }: { id: string }) {
  const t = useLiveTemplate(id);
  const exercises = useExercises();
  const s = useSettings();
  if (t === null) return <div className="screen"><Header backTo="settings/sessions" backLabel="Sessions" title="Not found" /></div>;
  if (!t || !exercises || !s) return null;

  const active = exercises.filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const labels = supersetLabels(t.items);
  const save = (fn: (x: SessionTemplate) => void) => {
    const copy = structuredClone(t);
    fn(copy);
    return repo.saveTemplate(copy);
  };
  const setItem = (i: number, patch: Partial<TemplateItem>) =>
    save((x) => {
      const item = { ...x.items[i]!, ...patch };
      if (!item.group) delete item.group;
      if (item.repMax < item.repMin) item.repMax = item.repMin;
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
      window.alert('Remove this session from the queue first.');
      return;
    }
    if (!window.confirm(`Delete ${t.name}?`)) return;
    await repo.deleteTemplate(t.id);
    go('settings/sessions');
  };

  return (
    <div className="screen">
      <Header backTo="settings/sessions" backLabel="Sessions" eyebrow={`~${estMinutes(t.items)} min`} title={t.name} />
      <Card>
        <div className="stack">
          <Field label="Name"><TextInput label="Session name" value={t.name} onCommit={(name) => save((x) => { x.name = name; })} /></Field>
          <div className="between">
            <div>
              <div className="h3">Leg day</div>
              <div className="small muted">Blocks key rides for {s.minHoursAfterLegs} h after</div>
            </div>
            <Toggle label="Leg day" checked={t.legDay} onChange={(v) => save((x) => { x.legDay = v; })} />
          </div>
        </div>
      </Card>

      {t.items.length === 0 && <Card><Empty title="No exercises" text="Add the first one below." /></Card>}

      {t.items.map((item, i) => (
        <Card key={`${i}-${item.exerciseId}`}>
          <div className="between" style={{ marginBottom: 10 }}>
            <div className="h3 grow">
              {labels[i] && <span className="tag" style={{ marginRight: 8 }}>{labels[i]}</span>}
              {byId.get(item.exerciseId)?.name ?? 'Unknown'}
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button className="icon-btn plain" type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
              <button className="icon-btn plain" type="button" aria-label="Move down" disabled={i === t.items.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
              <button className="icon-btn plain" type="button" aria-label="Remove exercise" onClick={() => save((x) => { x.items.splice(i, 1); })}><Trash2 /></button>
            </div>
          </div>
          <div className="stack">
            <Field label="Exercise">
              <select className="select" value={item.exerciseId} onChange={(e) => setItem(i, { exerciseId: e.target.value })}>
                {active.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </Field>
            <div className="grid3">
              <Field label="Sets"><NumInput label="Sets" value={item.sets} onCommit={(v) => v && v > 0 && setItem(i, { sets: v })} /></Field>
              <Field label="Reps min"><NumInput label="Minimum reps" value={item.repMin} onCommit={(v) => v && v > 0 && setItem(i, { repMin: v })} /></Field>
              <Field label="Reps max"><NumInput label="Maximum reps" value={item.repMax} onCommit={(v) => v && v > 0 && setItem(i, { repMax: v })} /></Field>
            </div>
            <div className="grid2">
              <Field label="Rest sec"><NumInput label="Rest in seconds" value={item.restSec} onCommit={(v) => v !== undefined && setItem(i, { restSec: v })} /></Field>
              <Field label="Superset">
                <select className="select" value={item.group ?? ''} onChange={(e) => setItem(i, { group: e.target.value || undefined })}>
                  {GROUPS.map((g) => <option key={g} value={g}>{g ? `Group ${g}` : 'None'}</option>)}
                </select>
              </Field>
            </div>
          </div>
        </Card>
      ))}

      <Card>
        <Field label="Add exercise">
          <select className="select" value="" onChange={(e) => e.target.value && add(e.target.value)}>
            <option value="">Choose…</option>
            {active.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
      </Card>

      <div className="grid2">
        <button className="btn secondary" type="button" onClick={async () => { const c = await repo.duplicateTemplate(t.id); if (c) go(`settings/sessions/${c}`); }}>
          <Copy size={18} /> Duplicate
        </button>
        <button className="btn danger" type="button" onClick={remove}><Trash2 size={18} /> Delete</button>
      </div>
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

function QueueEditor() {
  const s = useSettings();
  const templates = useTemplates();
  if (!s || !templates) return null;
  const { order, pointer } = s.queue;
  const nextIdx = order.length ? pointer % order.length : -1;
  const name = (id: string) => templates.find((t) => t.id === id)?.name ?? 'Missing session';
  const saveQueue = (o: string[], p: number) => repo.updateSettings({ queue: { order: o, pointer: Math.max(0, Math.min(p, Math.max(0, o.length - 1))) } });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const o = [...order];
    [o[i], o[j]] = [o[j]!, o[i]!];
    const p = nextIdx === i ? j : nextIdx === j ? i : nextIdx;
    return saveQueue(o, p);
  };
  const remove = (i: number) => {
    const o = order.filter((_, k) => k !== i);
    const p = i < nextIdx ? nextIdx - 1 : nextIdx;
    return saveQueue(o, p >= o.length ? 0 : p);
  };
  const notQueued = templates.filter((t) => !order.includes(t.id));

  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Rotation" title="Queue" />
      <Card flush>
        {order.length === 0 && <Empty title="Empty queue" text="Add sessions below." />}
        {order.map((id, i) => (
          <div key={`${id}-${i}`} className="list-row" style={{ cursor: 'default' }}>
            <span className="muted num" style={{ width: 18 }}>{i + 1}</span>
            <span className="grow">{name(id)}</span>
            {i === nextIdx ? (
              <span className="chip solid">Next</span>
            ) : (
              <button className="btn ghost sm" type="button" style={{ minHeight: 36 }} onClick={() => saveQueue(order, i)}>Make next</button>
            )}
            <button className="icon-btn plain" type="button" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp /></button>
            <button className="icon-btn plain" type="button" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown /></button>
            <button className="icon-btn plain" type="button" aria-label={`Remove ${name(id)} from queue`} onClick={() => remove(i)}><Trash2 /></button>
          </div>
        ))}
      </Card>
      {notQueued.length > 0 && (
        <Card>
          <Field label="Add to queue">
            <select className="select" value="" onChange={(e) => e.target.value && saveQueue([...order, e.target.value], nextIdx)}>
              <option value="">Choose…</option>
              {notQueued.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </Card>
      )}
    </div>
  );
}

/* ---------------- exercises ---------------- */

function Exercises() {
  const exercises = useExercises();
  if (!exercises) return null;
  const sorted = [...exercises].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
  const create = async () => go(`settings/exercises/${await repo.createExercise('New exercise')}`);
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Exercises" />
      <button className="btn secondary block" type="button" onClick={create}><Plus size={18} /> New exercise</button>
      <Card flush>
        {sorted.map((e) => (
          <LinkRow key={e.id} to={`settings/exercises/${e.id}`} label={<span className={e.archived ? 'muted' : ''}>{e.name}</span>} value={e.archived ? 'archived' : `+${e.increment} ${unitOf(e)}`} />
        ))}
      </Card>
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
const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'rear-delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];

function ExerciseEditor({ id }: { id: string }) {
  const exercises = useExercises();
  if (!exercises) return null;
  const e = exercises.find((x) => x.id === id);
  if (!e) return <div className="screen"><Header backTo="settings/exercises" backLabel="Exercises" title="Not found" /></div>;
  const save = (patch: Partial<Exercise>) => repo.saveExercise({ ...e, ...patch });
  return (
    <div className="screen">
      <Header backTo="settings/exercises" backLabel="Exercises" title={e.name} />
      <Card>
        <div className="stack">
          <Field label="Name"><TextInput label="Exercise name" value={e.name} onCommit={(name) => save({ name })} /></Field>
          <Field label="Type">
            <select className="select" value={e.kind} onChange={(ev) => save({ kind: ev.target.value as ExerciseKind })}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
          <div className="field">
            <span>Unit</span>
            <Segmented<Unit>
              label="Weight unit"
              value={unitOf(e)}
              onChange={(u) => repo.setExerciseUnit(e.id, u)}
              options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
            />
          </div>
          <Field label={`Weight step ${unitOf(e)}`}>
            <NumInput decimal label={`Weight increment in ${unitOf(e)}`} value={e.increment} onCommit={(v) => v && v > 0 && save({ increment: v })} />
          </Field>
          <div className="field">
            <span>Progression</span>
            <Segmented<ProgressionType>
              label="Progression type"
              value={e.progression}
              onChange={(progression) => save({ progression })}
              options={[{ value: 'double', label: 'Rep range' }, { value: 'fixed', label: 'Fixed reps' }]}
            />
          </div>
        </div>
      </Card>
      <Card>
        <div className="eyebrow" style={{ marginBottom: 10 }}>Muscles</div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {MUSCLES.map((m) => {
            const on = e.muscles.includes(m);
            return (
              <button key={m} type="button" className="chip chip-btn" aria-pressed={on} onClick={() => save({ muscles: on ? e.muscles.filter((x) => x !== m) : [...e.muscles, m] })}>
                {m.replace('-', ' ')}
              </button>
            );
          })}
        </div>
      </Card>
      <Card>
        <div className="between">
          <div>
            <div className="h3">Archived</div>
            <div className="small muted">Hidden from pickers, history kept</div>
          </div>
          <Toggle label="Archived" checked={e.archived} onChange={(archived) => save({ archived })} />
        </div>
      </Card>
    </div>
  );
}

/* ---------------- targets ---------------- */

function Cycling() {
  const s = useSettings();
  if (!s) return null;
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Cycling" />
      <Card>
        <div className="stack">
          <Field label="Z2 minutes per week">
            <NumInput label="Z2 minutes per week" value={s.z2MinutesPerWeek} onCommit={(v) => v !== undefined && repo.updateSettings({ z2MinutesPerWeek: v })} />
          </Field>
          <Field label="Key rides per week">
            <NumInput label="Key rides per week" value={s.keyRidesPerWeek} onCommit={(v) => v !== undefined && repo.updateSettings({ keyRidesPerWeek: v })} />
          </Field>
          <Field label="Hours between Legs and key ride">
            <NumInput label="Minimum hours after leg day" value={s.minHoursAfterLegs} onCommit={(v) => v !== undefined && repo.updateSettings({ minHoursAfterLegs: v })} />
          </Field>
        </div>
      </Card>
      <div className="small muted">Key rides alternate tempo (3×12) and VO2 (5×4) based on the last one you logged.</div>
    </div>
  );
}

function Nutrition() {
  const s = useSettings();
  if (!s) return null;
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Nutrition" />
      <Card>
        <div className="stack">
          <div className="field">
            <span>Phase</span>
            <Segmented<Phase>
              label="Phase"
              value={s.phase}
              onChange={(phase) => repo.updateSettings({ phase, phaseStart: toISODate(new Date()) })}
              options={[{ value: 'cut', label: 'Cut' }, { value: 'maintain', label: 'Maintain' }, { value: 'bulk', label: 'Bulk' }]}
            />
          </div>
          <Field label="Phase started">
            <input className="input" type="date" value={s.phaseStart} onChange={(e) => e.target.value && repo.updateSettings({ phaseStart: e.target.value })} />
          </Field>
          <div className="grid2">
            <Field label="Protein g/kg">
              <NumInput decimal label="Protein grams per kg" value={s.proteinGPerKg} onCommit={(v) => v !== undefined && repo.updateSettings({ proteinGPerKg: v })} />
            </Field>
            <Field label="Fat g/kg">
              <NumInput decimal label="Fat grams per kg" value={s.fatGPerKg} onCommit={(v) => v !== undefined && repo.updateSettings({ fatGPerKg: v })} />
            </Field>
          </div>
        </div>
      </Card>
      <div className="small muted">
        Cut = TDEE − 400 kcal, bulk = TDEE + 250. On a cut, lifts hold their load instead of progressing. Key-ride days get +250 kcal.
      </div>
    </div>
  );
}

/* ---------------- data ---------------- */

/** Shows viewport numbers so layout bugs on iOS can be diagnosed from a screenshot. */
function ViewportDebug() {
  const probe = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState('');
  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const root = getComputedStyle(document.documentElement);
    setInfo(
      [
        `screen ${screen.width}×${screen.height}`,
        `inner ${innerWidth}×${innerHeight}`,
        `visual ${Math.round(visualViewport?.height ?? 0)}`,
        `safe top ${cs.paddingTop} bottom ${cs.paddingBottom}`,
        `vp-gap ${root.getPropertyValue('--vp-gap') || '0'}`,
        `standalone ${matchMedia('(display-mode: standalone)').matches}`,
      ].join(' · '),
    );
  }, []);
  return (
    <div className="tiny muted num" style={{ marginTop: 8 }}>
      <div ref={probe} style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', position: 'absolute', visibility: 'hidden' }} />
      {info}
    </div>
  );
}

function Data() {
  const s = useSettings();
  const [persisted, setPersisted] = useState<boolean | undefined>();
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  if (!s) return null;

  const doExport = async () => {
    const data = await exportData(db);
    const name = `wrk-backup-${toISODate(new Date())}.json`;
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
      await repo.updateSettings({ lastBackupAt: Date.now() });
      setMsg('Backup exported.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg(`Export failed: ${(e as Error).message}`);
    }
  };

  const doImport = async (f: File) => {
    try {
      const backup = parseBackup(await f.text());
      if (!window.confirm('Replace ALL current data with this backup?')) return;
      await importData(db, backup);
      setMsg('Backup restored.');
    } catch (e) {
      setMsg(`Import failed: ${(e as Error).message}. Nothing was changed.`);
    }
  };

  const wipe = async () => {
    if (!window.confirm('Delete ALL data and reset to the starting program?')) return;
    if (!window.confirm('Really? This cannot be undone.')) return;
    await repo.wipe();
    setMsg('All data deleted.');
  };

  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" title="Backup & data" />
      <Card>
        <div className="stack">
          <div className="small muted">
            Everything is stored only on this phone. Export a backup to Files or iCloud Drive now and then.
          </div>
          <div className="between small">
            <span>Last backup</span>
            <span className="num">{s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleDateString('en-GB') : 'Never'}</span>
          </div>
          <div className="between small">
            <span>Persistent storage</span>
            <span className={persisted === false ? 'warn-text' : ''}>{persisted === undefined ? '…' : persisted ? 'On' : 'Not granted'}</span>
          </div>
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
          {msg && <div className="small" role="status">{msg}</div>}
        </div>
      </Card>
      <button className="btn danger block" type="button" onClick={wipe}>Delete all data</button>
      <ViewportDebug />
    </div>
  );
}
