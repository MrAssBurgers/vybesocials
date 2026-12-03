import { afterEach, describe, expect, it, vi } from 'vitest';
const create = vi.hoisted(() => vi.fn());
vi.mock('@/lib/firebase/chats', () => ({ createDmChat: create }));
import { deterministicDmId, openDirectChatId } from './openDirectChat';

afterEach(() => { vi.useRealTimers(); create.mockReset(); });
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
  it('never falls back across an account change or without the viewer profile', async () => {
    create.mockRejectedValue(Object.assign(new Error('Open this profile again.'), { code: 'account-changed' }));
    await expect(openDirectChatId('bob', 'alice')).rejects.toMatchObject({ code: 'account-changed' });
    create.mockRejectedValue(new Error('offline'));
    await expect(openDirectChatId('bob', undefined)).rejects.toThrow('offline');
    expect(deterministicDmId('alice', 'alice')).toBeNull();
    expect(deterministicDmId('a_b', 'c')).toBeNull();
  });
});
