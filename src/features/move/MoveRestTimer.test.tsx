import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveRestTimer, startRestTimer, type RestTimerCheckpoint } from './MoveRestTimer';
import { restRemainingMs } from './restTimer';

const start = new Date('2026-01-01T00:00:00Z').getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Fixture({ initial, next }: { initial: RestTimerCheckpoint; next: () => void }) {
  const [timer, save] = useState(initial);
  return <MoveRestTimer timer={timer} onChange={save} onNextSet={next} />;
}

describe('workout rest timer', () => {
  it('preserves the fraction of a second when pausing and resuming', () => {
    render(<Fixture initial={startRestTimer(65000)} next={vi.fn()} />);
    expect(screen.getByRole('timer')).toHaveTextContent('1:05');
    act(() => vi.advanceTimersByTime(4550));
    fireEvent.click(screen.getByRole('button', { name: 'Pause rest' }));
    act(() => vi.advanceTimersByTime(90000));
    expect(screen.getByRole('status')).toHaveTextContent('Rest paused');
    expect(screen.getByRole('timer')).toHaveTextContent('1:01');
    fireEvent.click(screen.getByRole('button', { name: 'Resume rest' }));
    act(() => vi.advanceTimersByTime(450));
    expect(screen.getByRole('timer')).toHaveTextContent('1:00');
  });

  it('restores an expired saved deadline, leaving the next set to the user', () => {
    const saved = JSON.stringify(startRestTimer(90000));
    vi.setSystemTime(start + 4 * 60 * 60 * 1000);
    const next = vi.fn();
    render(<Fixture initial={JSON.parse(saved)} next={next} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(screen.getByRole('status')).toHaveTextContent('Rest complete');
    expect(next).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next set' }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('stops ticking while hidden and recomputes from the deadline on return', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const view = render(<Fixture initial={startRestTimer(60000)} next={vi.fn()} />);
    hidden.mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(start + 42000);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByRole('timer')).toHaveTextContent('0:18');
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('restores a paused checkpoint and clamps a backward clock change', () => {
    const timer = startRestTimer(45000);
    expect(restRemainingMs(timer, start - 120000)).toBe(45000);
    const paused: RestTimerCheckpoint = { state: 'paused', durationMs: 45000, remainingMs: 3421 };
    vi.setSystemTime(start + 500000);
    render(<Fixture initial={paused} next={vi.fn()} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:04');
    expect(screen.getByRole('button', { name: 'Resume rest' })).toBeEnabled();
  });
});
