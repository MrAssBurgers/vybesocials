import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CountUp, motionOff } from './moveMotion';

afterEach(() => {
  document.documentElement.classList.remove('reduce-motion');
  delete document.documentElement.dataset.animSpeed;
});

describe('CountUp', () => {
  it('gives screen readers the real number while the visible one animates', () => {
    const { container } = render(<CountUp value={750} fromZero/>);
    expect(container.querySelector('.sr-only')?.textContent).toBe('750');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows the final number at once when motion is reduced', () => {
    document.documentElement.classList.add('reduce-motion');
    const { container } = render(<CountUp value={42} fromZero/>);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('42');
  });

  it('treats animation speed "None" as reduced motion', () => {
    expect(motionOff()).toBe(false);
    document.documentElement.dataset.animSpeed = 'instant';
    expect(motionOff()).toBe(true);
  });
});
