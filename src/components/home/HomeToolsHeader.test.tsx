import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HomeToolsHeader } from './HomeToolsHeader';
import { openFriendLink } from '@/lib/friendLinkUi';

vi.mock('@/lib/friendLinkUi', () => ({ openFriendLink: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const setup = () => {
  const customize = vi.fn();
  render(<MemoryRouter><HomeToolsHeader onCustomize={customize}><p>Saved optional widget</p></HomeToolsHeader></MemoryRouter>);
  return { user: userEvent.setup(), customize };
};
it('keeps tools out of the feed until opened and preserves their destinations', async () => {
  const { user } = setup();
  expect(screen.queryByRole('link', { name: 'Wallet' })).toBeNull();
  expect(screen.queryByText('Saved optional widget')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Explore tools' }));
  expect(screen.getByRole('dialog', { name: 'Explore tools' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Wallet' })).toHaveAttribute('href', '/wallet');
  expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/marketplace');
  expect(screen.getByRole('link', { name: 'VYBE DNA' })).toHaveAttribute('href', '/vybe-dna');
  expect(screen.queryByRole('link', { name: /^VYBE MOVE ?\(beta\)$/ })).toBeNull();
  expect(screen.getByText('Saved optional widget')).toBeVisible();
});
it('contains focus and returns it to Explore tools after Escape', async () => {
  const { user } = setup();
  const trigger = screen.getByRole('button', { name: 'Explore tools' });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog');
  for (let index = 0; index < 8; index++) {
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  }
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(trigger).toHaveFocus();
});
it('opens Customize from the keyboard menu without adding another Create action', async () => {
  const { user, customize } = setup();
  screen.getByRole('button', { name: 'Home menu' }).focus();
  await user.keyboard('{Enter}');
  await user.keyboard('{ArrowDown}{Enter}');
  await waitFor(() => expect(customize).toHaveBeenCalledOnce());
  expect(screen.queryByRole('button', { name: /create/i })).toBeNull();
});
it('closes tools before handing off to the existing Friend Link flow', async () => {
  const { user } = setup();
  await user.click(screen.getByRole('button', { name: 'Explore tools' }));
  await user.click(screen.getByRole('button', { name: /Friend Link/ }));
  await waitFor(() => expect(openFriendLink).toHaveBeenCalledOnce());
  expect(screen.queryByRole('dialog')).toBeNull();
});
