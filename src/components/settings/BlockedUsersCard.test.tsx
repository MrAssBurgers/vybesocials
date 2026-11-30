import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { BlockedUsersCard } from './BlockedUsersCard';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { id: 'test-profile', user_id: 'test-user' } }) }));
vi.mock('@/lib/firebase', () => ({ db: { from: () => ({ select: () => ({ eq: () => ({ order: request }) }) }) } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('shows a failed read and explicit retry instead of claiming there are no blocks', async () => {
  request.mockResolvedValueOnce({ data: null, error: new Error('unavailable') }).mockResolvedValueOnce({ data: [], error: null });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><BlockedUsersCard /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  expect(screen.queryByText('No blocked accounts')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry blocked accounts' }));
  await waitFor(() => expect(screen.getByText('No blocked accounts')).toBeInTheDocument());
  expect(request).toHaveBeenCalledTimes(2);
  client.clear();
});
