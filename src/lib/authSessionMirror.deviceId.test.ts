import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  AUTH_BACKUP_KEY, DEVICE_ID_KEY, ensureAuthStorageReady, firebaseAuthStorageKey, flushAuthVault, mirrorAuthUserJson,
  resetAuthStoragePrepareForTests, seedFirebaseAuthFromBackup, setAuthVaultTransportForTests, writeAuthVault,
} from './authSessionMirror';

const session = (uid: string) => JSON.stringify({ uid, apiKey: 'qa-key', emailVerified: true, isAnonymous: false, providerData: [], stsTokenManager: { refreshToken: uid, accessToken: uid, expirationTime: 2000000000000 } });
const field = (json: string | null) => (json ? JSON.parse(json).vybeDeviceId : undefined);

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); resetAuthStoragePrepareForTests(); });
afterEach(() => { resetAuthStoragePrepareForTests(); setAuthVaultTransportForTests(null); localStorage.clear(); sessionStorage.clear(); });

it('backs up the device id with the session but keeps it out of the SDK copy', async () => {
  localStorage.setItem(DEVICE_ID_KEY, 'device-1');
  let stored: string | null = null;
  setAuthVaultTransportForTests({ read: async () => stored, write: async (_key, value) => { stored = value; } });
  mirrorAuthUserJson(localStorage, 'qa-key', session('alice'));
  writeAuthVault(session('alice'));
  await flushAuthVault();
  expect(localStorage.getItem(firebaseAuthStorageKey('qa-key'))).toBe(session('alice'));
  expect(field(localStorage.getItem(AUTH_BACKUP_KEY))).toBe('device-1');
  expect(field(stored)).toBe('device-1');
});

it('restores the trusted device id when the local backup seeds a lost session', () => {
  localStorage.setItem(DEVICE_ID_KEY, 'device-1');
  mirrorAuthUserJson(localStorage, 'qa-key', session('alice'));
  localStorage.removeItem(firebaseAuthStorageKey('qa-key'));
  localStorage.setItem(DEVICE_ID_KEY, 'fresh-random-id');
  expect(seedFirebaseAuthFromBackup(localStorage, 'qa-key')).toBe(true);
  expect(localStorage.getItem(DEVICE_ID_KEY)).toBe('device-1');
  expect(field(localStorage.getItem(firebaseAuthStorageKey('qa-key')))).toBeUndefined();
});

it('restores the trusted device id when the native vault brings back a wiped session', async () => {
  const vault = JSON.stringify({ ...JSON.parse(session('alice')), vybeDeviceId: 'device-1' });
  setAuthVaultTransportForTests({ read: async () => vault, write: async () => {} });
  await ensureAuthStorageReady('qa-key', 'Mozilla/5.0 (iPhone)');
  expect(localStorage.getItem(DEVICE_ID_KEY)).toBe('device-1');
  expect(localStorage.getItem(firebaseAuthStorageKey('qa-key'))).toBe(session('alice'));
});

it('ignores a malformed device id in a backup', () => {
  localStorage.setItem(AUTH_BACKUP_KEY, JSON.stringify({ ...JSON.parse(session('alice')), vybeDeviceId: 'bad\nid' }));
  expect(seedFirebaseAuthFromBackup(localStorage, 'qa-key')).toBe(true);
  expect(localStorage.getItem(DEVICE_ID_KEY)).toBeNull();
});
