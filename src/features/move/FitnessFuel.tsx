import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Copy, Droplets, Minus, Plus, Trash2, Utensils } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dayTotals, loadRecentDays, recentFoods, useFitnessDay, type FoodEntry, type MealSlot } from './fitnessDay';
import { meals } from './moveMeals';
import type { MoveOwner } from './moveService';
import { CountUp, usePulse } from './moveMotion';

const GLASS_ML = 250;
const slots: [MealSlot, string][] = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks']];
const newId = () => (globalThis.crypto?.randomUUID?.() ?? String(Date.now() + Math.random())).slice(0, 36);
const optional = (raw: string): number | null => raw.trim() === '' ? null : Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : NaN;

export type FitnessDayState = ReturnType<typeof useFitnessDay>;

/** Takes the screen's single day state, so water and food never overwrite each other. */
export function WaterCard({ fitness, compact = false }: { fitness: FitnessDayState; compact?: boolean }) {
  const { day, update, status } = fitness;
  const [pulse, bump] = usePulse();
  const glasses = Math.round(day.waterMl / GLASS_ML);
  return <section className="mv-panel mv-water" aria-labelledby="mv-water-title" data-compact={compact || undefined}>
    <div className="mv-line"><h2 id="mv-water-title"><Droplets aria-hidden className="mv-inline-icon"/>Water</h2><span className="mv-soft"><CountUp value={day.waterMl}/> ml{status === 'error' ? ' · not saved' : ''}</span></div>
    <div className="mv-water__glasses" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => { const fresh = pulse > 0 && i === glasses - 1;
      return <i key={fresh ? i + '-' + pulse : i} data-full={i < glasses || undefined} data-fresh={fresh || undefined} style={{ '--i': i } as CSSProperties}/>; })}</div>
    <div className="mv-actions">
      <Button variant="outline" size="icon" aria-label="Remove a glass" disabled={day.waterMl === 0} onClick={() => update(d => ({ ...d, waterMl: Math.max(0, d.waterMl - GLASS_ML) }))}><Minus aria-hidden/></Button>
      <Button onClick={() => { bump(); update(d => ({ ...d, waterMl: Math.min(10000, d.waterMl + GLASS_ML) })); }}><Plus aria-hidden/>Add a glass ({GLASS_ML} ml)</Button>
    </div>
    <p role="status" className="sr-only">{glasses} {glasses === 1 ? 'glass' : 'glasses'} today</p>
  </section>;
}

export function FitnessFuel({ owner, youth }: { owner: MoveOwner; youth: boolean }) {
  const fitness = useFitnessDay(owner);
  const { day, ready, update, status } = fitness;
  const [recents, setRecents] = useState<FoodEntry[]>([]);
  const [yesterday, setYesterday] = useState<FoodEntry[]>([]);
  const [meal, setMeal] = useState<MealSlot>(() => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; });
  const [form, setForm] = useState({ name: '', servings: '1', calories: '', protein: '', carbs: '', fat: '' });
  const [error, setError] = useState('');
  useEffect(() => { let live = true; void loadRecentDays(owner, 7).then(days => { if (!live) return; setRecents(recentFoods(days.slice(1).map(d => d.day))); setYesterday(days[1]?.day.foods ?? []); }); return () => { live = false; }; }, [owner.profileId]);
  const totals = dayTotals(day.foods);
  const add = (food: Omit<FoodEntry, 'id' | 'at'>) => update(d => ({ ...d, foods: [...d.foods, { ...food, id: newId(), at: Date.now() }].slice(0, 60) }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = form.name.trim();
    const servings = Number(form.servings);
    if (!name) { setError('Name the food.'); return; }
    if (!Number.isFinite(servings) || servings <= 0 || servings > 20) { setError('Servings must be between 0.25 and 20.'); return; }
    const values = youth ? { calories: null, protein: null, carbs: null, fat: null } :
      { calories: optional(form.calories), protein: optional(form.protein), carbs: optional(form.carbs), fat: optional(form.fat) };
    if (Object.values(values).some(v => Number.isNaN(v))) { setError('Numbers must be zero or more. Leave a box empty if you do not know it.'); return; }
    add({ name: name.slice(0, 80), meal, servings, ...values });
    setForm({ name: '', servings: '1', calories: '', protein: '', carbs: '', fat: '' }); setError('');
  }
  const shown = (t: { value: number; unknown: number }, unit: string): ReactNode => t.unknown && t.value === 0 ? 'Unknown' : <><CountUp value={t.value} fromZero/>{unit}{t.unknown ? ' + ' + t.unknown + ' unknown' : ''}</>;

  return <div className="mv-flow mv-tab-pane mv-fuel">
    <WaterCard fitness={fitness}/>
    <section className="mv-panel mv-flow" aria-labelledby="mv-food-title">
      <div className="mv-line"><h2 id="mv-food-title"><Utensils aria-hidden className="mv-inline-icon"/>Today’s food</h2><span className="mv-soft" role="status">{status === 'saving' ? 'Saving…' : status === 'error' ? 'Not saved, check your connection' : ''}</span></div>
      {!youth && day.foods.length > 0 && <ul className="mv-macros" aria-label="Today’s totals">
        <li><b>{shown(totals.calories, '')}</b><span>kcal</span></li><li><b>{shown(totals.protein, ' g')}</b><span>protein</span></li>
        <li><b>{shown(totals.carbs, ' g')}</b><span>carbs</span></li><li><b>{shown(totals.fat, ' g')}</b><span>fat</span></li></ul>}
      {youth && <p className="mv-note">For members under 18, Fuel tracks meals and water only. Growing bodies need regular, varied meals, so there are no calorie targets here.</p>}
      {!ready ? <p role="status">Loading today…</p> : slots.map(([id, label]) => { const items = day.foods.filter(f => f.meal === id); return items.length ? <div key={id} className="mv-mealgroup">
        <h3>{label}</h3><ul>{items.map(f => <li key={f.id}><span><strong>{f.name}</strong><small>{f.servings !== 1 ? f.servings + ' servings · ' : ''}{youth ? '' : f.calories == null ? 'Calories unknown' : Math.round(f.calories * f.servings) + ' kcal'}</small></span>
          <Button variant="ghost" size="icon" aria-label={'Remove ' + f.name} onClick={() => update(d => ({ ...d, foods: d.foods.filter(x => x.id !== f.id) }))}><Trash2 aria-hidden/></Button></li>)}</ul></div> : null; })}
      {ready && day.foods.length === 0 && <p className="mv-soft">Nothing logged yet today.</p>}
    </section>
    <section className="mv-panel mv-flow" aria-labelledby="mv-addfood-title">
      <h2 id="mv-addfood-title">Add food</h2>
      <div className="mv-seg" role="radiogroup" aria-label="Meal">{slots.map(([id, label]) => <label key={id}><input type="radio" name="mv-meal" checked={meal === id} onChange={() => setMeal(id)}/>{label}</label>)}</div>
      {(recents.length > 0 || yesterday.length > 0) && <div className="mv-flow">
        {yesterday.some(f => f.meal === meal) && <Button variant="outline" onClick={() => yesterday.filter(f => f.meal === meal).forEach(({ id: _id, at: _at, ...f }) => add(f))}><Copy aria-hidden/>Copy yesterday’s {slots.find(s => s[0] === meal)![1].toLowerCase()}</Button>}
        {recents.length > 0 && <div><h3 className="mv-small">Recent</h3><div className="mv-chiprow">{recents.map(f => <button type="button" key={f.id} className="mv-chip" onClick={() => add({ ...f, meal })}><Plus aria-hidden/>{f.name}</button>)}</div></div>}
      </div>}
      <form className="mv-flow mv-foodform" onSubmit={submit}>
        <label>Food<input value={form.name} maxLength={80} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Greek yogurt with berries" required/></label>
        <label>Servings<input type="number" min="0.25" max="20" step="0.25" inputMode="decimal" value={form.servings} onChange={e => setForm({ ...form, servings: e.target.value })}/></label>
        {!youth && <fieldset className="mv-foodform__grid"><legend className="mv-small">Per serving, optional. Leave blank if you do not know.</legend>
          {(['calories', 'protein', 'carbs', 'fat'] as const).map(k => <label key={k}>{k === 'calories' ? 'Calories (kcal)' : k[0].toUpperCase() + k.slice(1) + ' (g)'}<input type="number" min="0" step="any" inputMode="decimal" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })}/></label>)}</fieldset>}
        {error && <p role="alert">{error}</p>}
        <Button type="submit"><Plus aria-hidden/>Log food</Button>
      </form>
    </section>
    <section className="mv-panel mv-flow" aria-labelledby="mv-meals-title">
      <h2 id="mv-meals-title">Simple meal ideas</h2>
      <ul className="mv-mealideas">{meals.map(m => <li key={m.id}><details><summary><strong>{m.name}</strong><small>{m.minutes} min · {m.appliance}</small></summary>
        <p className="mv-small">{m.ingredients.map(i => i.name + ' ' + i.grams + ' g').join(' · ')}</p><ol>{m.steps.map(s => <li key={s}>{s}</li>)}</ol>
        <Button variant="outline" size="sm" onClick={() => add({ name: m.name, meal, servings: 1, calories: null, protein: null, carbs: null, fat: null })}><Plus aria-hidden/>Log this meal</Button></details></li>)}</ul>
      <p className="mv-soft mv-small">Coach can build a full meal plan and grocery list.</p>
    </section>
  </div>;
}
