import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const create = vi.hoisted(() => vi.fn());
const repair = vi.hoisted(() => ({ doc: vi.fn(), existing: vi.fn(), sync: vi.fn() }));
vi.mock('@/lib/firebase/chats', () => ({ createDmChat: create }));
vi.mock('@/lib/dmMembershipRepair', () => ({ getConversationDoc: repair.doc, findExistingDmBetweenProfiles: repair.existing }));
vi.mock('@/lib/firebase/profileResolve', () => ({ syncUserAuthIndex: repair.sync }));
import { deterministicDmId, findDirectChatId, openDirectChatId } from './openDirectChat';

beforeEach(() => { repair.doc.mockResolvedValue(null); repair.existing.mockResolvedValue(null); repair.sync.mockResolvedValue(undefined); });
afterEach(() => { vi.useRealTimers(); create.mockReset(); vi.clearAllMocks(); });
describe('opening a direct chat from a profile', () => {
  it('uses the discovered chat when it answers in time', async () => {
    create.mockResolvedValue('legacy-chat');
    await expect(openDirectChatId('bob', 'alice')).resolves.toBe('legacy-chat');
  });
  it('opens the deterministic chat when discovery fails or stalls', async () => {
    create.mockRejectedValue(Object.assign(new Error('Missing or insufficient permissions'), { code: 'permission-denied' }));
    await expect(openDirectChatId('bob', 'alice')).resolves.toBe('alice_bob');
    vi.useFakeTimers(); create.mockReturnValue(new Promise(() => {}));
    const pending = openDirectChatId('bob', 'alice', undefined, 4000);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(pending).resolves.toBe('alice_bob');
  });
  it('opens an existing deterministic chat after one read, without waiting on discovery', async () => {
    create.mockReturnValue(new Promise(() => {})); repair.doc.mockResolvedValue({ id: 'alice_bob' });
    await expect(openDirectChatId('bob', 'alice')).resolves.toBe('alice_bob');
  });
  it('looks the chat up without writing anything', async () => {
    repair.doc.mockResolvedValue({ id: 'alice_bob' });
    await expect(findDirectChatId('bob', 'alice', 'uid-a')).resolves.toBe('alice_bob'); expect(repair.sync).not.toHaveBeenCalled();
    repair.doc.mockResolvedValue(null); repair.existing.mockResolvedValue('legacy-chat');
    await expect(findDirectChatId('bob', 'alice', 'uid-a')).resolves.toBe('legacy-chat'); expect(repair.sync).toHaveBeenCalledWith('uid-a', 'alice', undefined);
    repair.existing.mockResolvedValue(null);
    await expect(findDirectChatId('bob', 'alice', 'uid-a')).resolves.toBe('alice_bob');
    expect(create).not.toHaveBeenCalled();
  });
  it('never falls back across an account change or without the viewer profile', async () => {
    create.mockRejectedValue(Object.assign(new Error('Open this profile again.'), { code: 'account-changed' }));
    await expect(openDirectChatId('bob', 'alice')).rejects.toMatchObject({ code: 'account-changed' });
    create.mockRejectedValue(new Error('offline'));
    await expect(openDirectChatId('bob', undefined)).rejects.toThrow('offline');
    expect(deterministicDmId('alice', 'alice')).toBeNull();
    expect(deterministicDmId('a_b', 'c')).toBeNull();
  });
});
