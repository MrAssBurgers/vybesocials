import { getDocument, setDocument } from '@/lib/firebase/firestoreDb';
import { moveCall, type MoveOwner } from './moveService';
import { isGymEquipment, type GymEquipmentId } from './movePlanEngine';

export type GymSource = { uri: string; title: string };
export type GymProfile = { name: string; address: string; summary: string; equipment: GymEquipmentId[]; other: string[]; sources: GymSource[]; checkedAt: number; custom?: string[] };

const localKey = (owner: MoveOwner) => 'vybe.move.gym.' + JSON.stringify([owner.uid, owner.profileId]);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Only well-formed fields survive; links must be https. */
export function cleanGymProfile(value: unknown): GymProfile | null {
  const v = value as Partial<GymProfile> | null;
  if (!v || typeof v !== 'object' || typeof v.name !== 'string' || !v.name.trim()) return null;
  return {
    name: text(v.name, 120), address: text(v.address, 200), summary: text(v.summary, 600),
    equipment: Array.isArray(v.equipment) ? [...new Set(v.equipment.filter(isGymEquipment))] : [],
    other: Array.isArray(v.other) ? v.other.filter((o): o is string => typeof o === 'string').map(o => o.slice(0, 40)).slice(0, 8) : [],
    sources: Array.isArray(v.sources) ? v.sources.filter(s => s && typeof s.uri === 'string' && /^https:\/\//i.test(s.uri)).slice(0, 6).map(s => ({ uri: s.uri, title: text(s.title, 120) })) : [],
    checkedAt: typeof v.checkedAt === 'number' ? v.checkedAt : 0,
    custom: Array.isArray(v.custom) ? v.custom.filter((c): c is string => typeof c === 'string' && !!c.trim()).map(c => c.trim().slice(0, 40)).slice(0, 12) : [],
  };
}

export async function loadGymProfile(owner: MoveOwner): Promise<GymProfile | null> {
  try {
    const remote = cleanGymProfile(await getDocument('profiles/' + owner.profileId + '/move_preferences', 'gym-profile'));
    if (remote) return remote;
  } catch { /* fall back to this device */ }
  try { return cleanGymProfile(JSON.parse(localStorage.getItem(localKey(owner)) ?? 'null')); } catch { return null; }
}

export async function saveGymProfile(owner: MoveOwner, profile: GymProfile): Promise<void> {
  try { localStorage.setItem(localKey(owner), JSON.stringify(profile)); } catch { /* optional */ }
  try { await setDocument('profiles/' + owner.profileId + '/move_preferences', 'gym-profile', { ...profile, version: 1 }, false); } catch { /* device copy is enough */ }
}

export async function lookUpGym(owner: MoveOwner, place: string): Promise<GymProfile> {
  const found = cleanGymProfile(await moveCall<unknown>('gymBroCoach', owner, { action: 'gym', place }));
  if (!found) throw new Error('No gym matched. Try the name with the city, or the street address.');
  return found;
}
