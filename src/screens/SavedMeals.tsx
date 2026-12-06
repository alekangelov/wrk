import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { SavedMeal } from '../db/schema';
import { repo, useSettings } from '../store';
import { Card, Empty, Header, NumInput, TextInput } from '../ui/kit';
import '../ui/settings.css';
import '../ui/meals.css';

function Group(props: { title?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="s-group">
      {props.title && <div className="eyebrow s-cap">{props.title}</div>}
      <Card flush>{props.children}</Card>
      {props.footer && <div className="s-foot">{props.footer}</div>}
    </div>
  );
}

const num = (s: string) => {
  const t = s.trim().replace(',', '.');
  const n = t === '' ? 0 : Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** Settings → Saved meals: add, edit, reorder, delete. */
export function SavedMeals() {
  const s = useSettings();
  if (!s) return null;
  const meals = s.meals ?? [];
  return (
    <div className="screen">
      <Header backTo="settings" backLabel="Settings" eyebrow="Nutrition" title="Saved meals" />
      <Group footer="Tap a meal in Log → Calories or Protein to add both numbers in one go.">
        {meals.length === 0 && <div className="list-row"><Empty title="No saved meals" text="Add one below, or use “Save as meal” while logging." /></div>}
        {meals.map((m, i) => <MealRow key={m.id} m={m} first={i === 0} last={i === meals.length - 1} />)}
      </Group>
      <AddMeal />
    </div>
  );
}

function MealRow({ m, first, last }: { m: SavedMeal; first: boolean; last: boolean }) {
  return (
    <div className="meal-edit">
      <div className="meal-edit-top">
        <TextInput label="Meal name" value={m.name} onCommit={(name) => repo.updateMeal(m.id, { name })} />
        <button className="icon-btn plain" type="button" aria-label={`Move ${m.name} up`} disabled={first} onClick={() => repo.moveMeal(m.id, -1)}><ArrowUp /></button>
        <button className="icon-btn plain" type="button" aria-label={`Move ${m.name} down`} disabled={last} onClick={() => repo.moveMeal(m.id, 1)}><ArrowDown /></button>
        <button className="icon-btn plain s-del" type="button" aria-label={`Delete ${m.name}`} onClick={() => repo.removeMeal(m.id)}><Trash2 /></button>
      </div>
      <div className="meal-edit-nums">
        <label>
          <NumInput label={`${m.name} calories`} value={m.kcal} onCommit={(v) => v !== undefined && v >= 0 && repo.updateMeal(m.id, { kcal: v })} />
          <span>kcal</span>
        </label>
        <label>
          <NumInput label={`${m.name} protein grams`} value={m.proteinG} onCommit={(v) => v !== undefined && v >= 0 && repo.updateMeal(m.id, { proteinG: v })} />
          <span>g P</span>
        </label>
      </div>
    </div>
  );
}

function AddMeal() {
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const k = num(kcal);
  const p = num(protein);
  const valid = name.trim() !== '' && k >= 0 && p >= 0 && k + p > 0;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await repo.addMeal({ name, kcal: k, proteinG: p });
    setName('');
    setKcal('');
    setProtein('');
  };
  return (
    <Group title="Add meal">
      <form className="meal-form s-pad" onSubmit={submit}>
        <input className="input text" type="text" aria-label="New meal name" placeholder="Name, e.g. Oats + whey" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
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
        <button className="btn primary sm block" type="submit" disabled={!valid}><Plus size={18} aria-hidden="true" />Add meal</button>
      </form>
    </Group>
  );
}
