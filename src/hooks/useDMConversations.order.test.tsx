import type { PropsWithChildren } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  uid: 'alice', listener: null as null | ((user: { uid: string } | null) => void), load: vi.fn(), fetchConversation: vi.fn(), members: vi.fn(), profiles: vi.fn(),
}));
const auth = vi.hoisted(() => ({ get currentUser() { return { uid: state.uid }; }, onAuthStateChanged(listener: typeof state.listener) { state.listener = listener; return () => {}; } }));
vi.mock('@/lib/firebase/authService', () => ({ getFirebaseAuth: () => auth }));
vi.mock('@/lib/firebase/functionsService', () => ({ invokeFunction: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: state.uid }, profile: { id: `profile-${state.uid}`, user_id: state.uid }, authReady: true }) }));
vi.mock('@/hooks/useAuthProfileId', () => ({ useAuthProfileId: () => `profile-${state.uid}` }));
vi.mock('@/hooks/useFriends', () => ({ useFriends: () => ({ data: [{ id: 'profile-carol' }, { id: 'profile-dave' }], isLoading: false }) }));
vi.mock('@/lib/firebase', () => ({ db: { from: () => ({ select: () => ({ eq: state.members }) }) } }));
vi.mock('@/lib/firebase/profileResolve', () => ({ syncUserAuthIndex: vi.fn() }));
vi.mock('@/lib/firebase/users', () => ({ getProfileByAuthUid: vi.fn() }));
const chats = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/firebase/chats', () => ({ listUserChats: vi.fn(), createDmChat: chats.create }));
vi.mock('@/lib/bugReportClient', () => ({ reportAppCrash: vi.fn() }));
vi.mock('@/lib/scheduleIdleWork', () => ({ scheduleIdleWork: (work: () => void) => { work(); return () => {}; } }));
vi.mock('@/lib/resolveSessionProfileId', () => ({ syncSessionProfileId: (value: string) => value }));
vi.mock('@/lib/warmDmConversation', () => ({ warmDmConversationBatch: vi.fn() }));
vi.mock('@/lib/markConversationRead', () => ({ markConversationReadForViewer: vi.fn(), getSessionAuthUid: vi.fn(), maxLastReadAt: vi.fn() }));
vi.mock('@/lib/conversationMessagesQuery', () => ({ fetchLatestMessagePerConversation: vi.fn(), fetchMessagesForConversations: vi.fn() }));
vi.mock('@/lib/dmMembershipRepair', () => ({ fetchMemberProfiles: state.profiles, fetchConversationForViewer: state.fetchConversation, fetchConversationMetaForList: vi.fn(), syntheticDeterministicConversation: vi.fn(), normalizeToProfileId: vi.fn(), inferOtherParticipantId: vi.fn(() => 'profile-bob') }));
vi.mock('@/lib/loadDMConversations', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/loadDMConversations')>(), loadDMConversations: state.load }));
import { useDMConversations } from './useDMConversations';
import { reportAccountSnapshot } from '@/lib/reportModerationService';
import { setActiveAuthUserId, setCachedCurrentProfile } from '@/lib/profileCache';

const conv = { id: 'thread-bob', member_ids: ['profile-alice', 'profile-bob'], members: [{ conversation_id: 'thread-bob', user_id: 'profile-alice' }, { conversation_id: 'thread-bob', user_id: 'profile-bob', profile: { id: 'profile-bob', username: 'bob' } }], last_message: { content: 'hey', created_at: '2026-10-04T00:00:00Z' } };

beforeEach(() => {
  localStorage.clear(); state.uid = 'alice'; setActiveAuthUserId('alice');
  setCachedCurrentProfile({ id: 'profile-alice', user_id: 'alice', username: 'alice', display_name: 'alice', avatar_url: null });
  state.listener?.({ uid: 'alice' }); reportAccountSnapshot();
  state.load.mockReset().mockResolvedValue({ data: [conv], error: null, profileId: 'profile-alice' });
  state.members.mockReset().mockResolvedValue({ data: [], error: null });
  chats.create.mockReset().mockResolvedValue('new-chat');
});
afterEach(cleanup);

describe('inbox order stays put', () => {
  it('does not create empty chats for friends who have none, so nobody jumps to the top', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useDMConversations(), { wrapper });
    await waitFor(() => expect(hook.result.current.isFetched).toBe(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(chats.create).not.toHaveBeenCalled();
    expect(hook.result.current.unpinnedConversations.map(row => row.id)).toEqual(['thread-bob']);
    // Opening the inbox again (a second list mount) must not create them either.
    renderHook(() => useDMConversations(), { wrapper });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(chats.create).not.toHaveBeenCalled();
    vi.useRealTimers(); client.clear();
  });
});
