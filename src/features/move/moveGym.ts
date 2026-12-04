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

/** The device position, rounded to about 1 km so only a neighborhood leaves the phone. */
export function approximatePosition(timeoutMs = 12000): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { reject(new Error('Location is not available on this device. Type your gym instead.')); return; }
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100 }),
      err => reject(new Error(err.code === 1 ? 'Location is off for VYBE. Allow location, or type your gym name and city.' : 'Could not get your location. Type your gym name and city.')),
      { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: timeoutMs },
    );
  });
}

/** Finds the closest gym to the user's approximate position (optionally matching a name they typed). */
export async function lookUpGymNear(owner: MoveOwner, name = ''): Promise<GymProfile> {
  const near = await approximatePosition();
  const found = cleanGymProfile(await moveCall<unknown>('gymBroCoach', owner, { action: 'gym', near, ...(name.trim().length >= 3 ? { place: name.trim() } : {}) }));
  if (!found) throw new Error('No gym found near you. Type its name and city instead.');
  return found;
}
