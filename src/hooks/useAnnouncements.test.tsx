import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ reads: [] as string[], invoke: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { id: 'author' } }) }));
vi.mock('@/hooks/useAuthProfileId', () => ({ useAuthProfileId: () => 'author' }));
vi.mock('@/lib/firebase', () => ({ db: { from: (name: string) => { state.reads.push(name); throw new Error(`Unexpected client read of ${name}`); } } }));
vi.mock('@/lib/firebase/functionsService', () => ({ invokeFunction: state.invoke }));
import { useCreateAnnouncement } from './useAnnouncements';

it('posts through the admin-checked server callable without reading other users or their push preferences', async () => {
  state.invoke.mockResolvedValue({ data: { id: 'announcement', notified: 2 }, error: null });
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useCreateAnnouncement(), { wrapper });
  await act(async () => { await result.current.mutateAsync({ title: 'News', content: 'Details' }); });
  expect(state.reads).toEqual([]);
  expect(state.invoke).toHaveBeenCalledWith('manageAnnouncement', { action: 'create', title: 'News', content: 'Details', image_url: null, media_type: 'image' });
});

it('shows the server reason when a post is refused', async () => {
  state.invoke.mockResolvedValue({ data: null, error: { message: 'Admin only' } });
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useCreateAnnouncement(), { wrapper });
  await expect(result.current.mutateAsync({ title: 'News', content: 'Details' })).rejects.toThrow('Admin only');
});
