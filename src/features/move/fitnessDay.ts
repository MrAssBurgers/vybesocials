import { useCallback, useEffect, useRef, useState } from 'react';
import { getDocument, setDocument } from '@/lib/firebase/firestoreDb';
import type { MoveOwner } from './moveService';

/** Local calendar day, so "today" follows the person's clock. */
export function localDayKey(date = new Date()): string {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
/** Nutrition values are null when unknown. Zero means the food really has none. */
export interface FoodEntry { id: string; name: string; meal: MealSlot; servings: number; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; at: number }
export interface DayLog { energy: number | null; soreness: number | null; waterMl: number; foods: FoodEntry[] }
export const emptyDay: DayLog = { energy: null, soreness: null, waterMl: 0, foods: [] };

const slots: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const scale = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
const nutrient = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 10) / 10 : null;

export function cleanFood(value: unknown): FoodEntry | null {
  const f = value as Record<string, unknown> | null;
  if (!f || typeof f !== 'object' || typeof f.id !== 'string' || typeof f.name !== 'string' || !f.name.trim()) return null;
  return { id: f.id.slice(0, 64), name: f.name.trim().slice(0, 80), meal: slots.includes(f.meal as MealSlot) ? f.meal as MealSlot : 'snack',
    servings: nutrient(f.servings, 20) || 1, calories: nutrient(f.calories, 5000), protein: nutrient(f.protein, 500), carbs: nutrient(f.carbs, 1000), fat: nutrient(f.fat, 500),
    at: typeof f.at === 'number' && Number.isFinite(f.at) ? f.at : 0 };
}

export function cleanDay(value: unknown): DayLog {
  const d = value as Record<string, unknown> | null;
  if (!d || typeof d !== 'object') return emptyDay;
  const water = typeof d.waterMl === 'number' && Number.isFinite(d.waterMl) ? Math.max(0, Math.min(10000, Math.round(d.waterMl))) : 0;
  const foods = Array.isArray(d.foods) ? d.foods.map(cleanFood).filter((f): f is FoodEntry => !!f).slice(0, 60) : [];
  return { energy: scale(d.energy), soreness: scale(d.soreness), waterMl: water, foods };
}

/** Totals keep track of entries with unknown values, so a missing number never reads as zero. */
export function dayTotals(foods: FoodEntry[]) {
  const total = (key: 'calories' | 'protein' | 'carbs' | 'fat') => {
    let sum = 0, unknown = 0;
    for (const f of foods) { const v = f[key]; if (v == null) unknown += 1; else sum += v * f.servings; }
    return { value: Math.round(sum), unknown };
  };
  return { calories: total('calories'), protein: total('protein'), carbs: total('carbs'), fat: total('fat') };
}

/** Recent foods, newest first, one per name, for quick re-logging. */
export function recentFoods(days: DayLog[], limit = 8): FoodEntry[] {
  const seen = new Set<string>(); const out: FoodEntry[] = [];
  for (const food of days.flatMap(d => d.foods).sort((a, b) => b.at - a.at)) {
    const key = food.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); out.push(food);
    if (out.length >= limit) break;
  }
  return out;
}

const dayCollection = (owner: MoveOwner) => 'profiles/' + owner.profileId + '/move_preferences';

/** One day's check-in, water and food. Changes show at once and save in the background (Firestore queues them offline). */
export function useFitnessDay(owner: MoveOwner, key = localDayKey()) {
  const [day, setDay] = useState<DayLog>(emptyDay);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const latest = useRef(emptyDay);
  useEffect(() => {
    let live = true;
    setReady(false);
    void getDocument(dayCollection(owner), 'day-' + key).then(d => { if (live) { latest.current = cleanDay(d); setDay(latest.current); setReady(true); } })
      .catch(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [owner.profileId, key]);
  const update = useCallback((change: (d: DayLog) => DayLog) => {
    const next = change(latest.current);
    latest.current = next; setDay(next); setStatus('saving');
    setDocument(dayCollection(owner), 'day-' + key, { ...next, day: key, source: 'fitness-day', version: 1 }, false)
      .then(() => { if (latest.current === next) setStatus('saved'); })
      .catch(() => setStatus('error'));
  }, [owner.profileId, key]);
  return { day, ready, status, update };
}

/** The last few days, for recents and weekly views. */
export async function loadRecentDays(owner: MoveOwner, count = 7, today = new Date()): Promise<{ key: string; day: DayLog }[]> {
  const keys = Array.from({ length: count }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - i); return localDayKey(d); });
  return Promise.all(keys.map(key => getDocument(dayCollection(owner), 'day-' + key).then(d => ({ key, day: cleanDay(d) })).catch(() => ({ key, day: emptyDay }))));
}

export function useFavorites(owner: MoveOwner) {
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void getDocument<{ favorites?: unknown }>(dayCollection(owner), 'library').then(d => {
      if (live && Array.isArray(d?.favorites)) setFavorites(d!.favorites.filter((id): id is string => typeof id === 'string').slice(0, 100));
    }).catch(() => {});
    return () => { live = false; };
  }, [owner.profileId]);
  const toggle = useCallback((id: string) => setFavorites(list => {
    const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
    void setDocument(dayCollection(owner), 'library', { favorites: next, source: 'fitness-library', version: 1 }, false).catch(() => {});
    return next;
  }), [owner.profileId]);
  return { favorites, toggle };
}

/* Device preferences: how Today is arranged and where VYBE opens. */
export type AreaPreference = 'social' | 'fitness' | 'both';
const areaKey = (uid: string) => 'vybe.area.preference.' + uid;
export function readAreaPreference(uid: string | undefined): AreaPreference {
  try { const v = uid ? localStorage.getItem(areaKey(uid)) : null; return v === 'fitness' || v === 'social' ? v : 'both'; } catch { return 'both'; }
}
export function saveAreaPreference(uid: string, value: AreaPreference) { try { localStorage.setItem(areaKey(uid), value); } catch { /* Optional. */ } }

export const todayCards = ['checkin', 'quick', 'schedule', 'highlights', 'history'] as const;
export type TodayCard = typeof todayCards[number];
export interface TodayLayout { order: TodayCard[]; hidden: TodayCard[] }
const layoutKey = (uid: string) => 'vybe.fitness.today.' + uid;
export function readTodayLayout(uid: string): TodayLayout {
  try {
    const raw = JSON.parse(localStorage.getItem(layoutKey(uid)) ?? 'null') as Partial<TodayLayout> | null;
    const order = (raw?.order ?? []).filter((c): c is TodayCard => todayCards.includes(c as TodayCard));
    return { order: [...new Set([...order, ...todayCards])], hidden: (raw?.hidden ?? []).filter((c): c is TodayCard => todayCards.includes(c as TodayCard)) };
  } catch { return { order: [...todayCards], hidden: [] }; }
}
export function saveTodayLayout(uid: string, layout: TodayLayout) { try { localStorage.setItem(layoutKey(uid), JSON.stringify(layout)); } catch { /* Optional. */ } }
