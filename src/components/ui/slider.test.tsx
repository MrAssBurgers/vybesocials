import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Slider } from './slider';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('names the focusable slider and lets keyboard users adjust it', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const change = vi.fn();
  render(<Slider defaultValue={[72]} min={0} max={100} aria-label="Sound effects volume" aria-valuetext="72 percent" onValueChange={change} />);
  const thumb = screen.getByRole('slider', { name: 'Sound effects volume' });
  expect(thumb).toHaveAttribute('tabindex', '0');
  expect(thumb).toHaveAttribute('aria-valuetext', '72 percent');
  fireEvent.keyDown(thumb, { key: 'ArrowRight' });
  expect(change).toHaveBeenLastCalledWith([73]);
});
