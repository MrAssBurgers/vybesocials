import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MoveSessionView } from './MoveSessionView';
import { beginSets, createSession, nextAfterRest, type MoveSession } from './moveWorkout';

afterEach(cleanup);

function Fixture({ initial, youth }: { initial: MoveSession; youth?: boolean }) {
  const [session, setSession] = useState(initial);
  return <><MoveSessionView session={session} change={setSession} busy={false} youth={youth}/>
    <button type="button" onClick={() => setSession(s => nextAfterRest(s))}>Skip rest</button></>;
}

const logIt = (reps: string, load?: string) => {
  fireEvent.change(screen.getByLabelText('Reps completed'), { target: { value: reps } });
  if (load) fireEvent.change(screen.getByLabelText(/Weight, both dumbbells/), { target: { value: load } });
  fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
};

describe('light-to-heavy sets in a live workout', () => {
  it('builds 40 × 12 → 60 × 8 → 80 × 4 on dumbbell Romanian deadlifts and fills each weight in', () => {
    const session = beginSets(createSession({ id: 'live', routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
      custom: [{ exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4 }] }));
    render(<Fixture initial={session} youth={false}/>);
    // Build-up sets default to easy.
    expect((screen.getByRole('radio', { name: /Easy/ }) as HTMLInputElement).checked).toBe(true);
    logIt('12', '40');

    expect(screen.getByText('60 lb (30 + 30) × 8').closest('p')?.textContent).toBe('Next set60 lb (30 + 30) × 8');
    expect(screen.getByLabelText('Light to heavy sets').textContent).toContain('80 lb (40 + 40)');

    fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }));
    expect((screen.getByLabelText(/Weight, both dumbbells/) as HTMLInputElement).value).toBe('60');
    expect(screen.getByText('30 lb in each hand')).toBeTruthy();
    expect(screen.getByText('Build-up set 2')).toBeTruthy();
    logIt('8');

    expect(screen.getByText('Next: top set')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }));
    expect((screen.getByLabelText(/Weight, both dumbbells/) as HTMLInputElement).value).toBe('80');
    expect(screen.getByText('Top set')).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Moderate/ }) as HTMLInputElement).checked).toBe(true);
  });
});

describe('rest timer controls and changed reps on the workout screen', () => {
  const start = () => beginSets(createSession({ id: 'controls', routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
    custom: [{ exerciseId: 'dumbbell-romanian-deadlift', sets: 3, target: 4 }] }));
  const seconds = () => screen.getByRole('timer', { name: 'Rest remaining' }).textContent;

  it('adds time, keeps your change for the exercise, picks a length, resets and shows the changed reps', () => {
    localStorage.clear();
    render(<Fixture initial={start()} youth={false}/>);
    fireEvent.click(screen.getByRole('radio', { name: /Moderate/ }));
    logIt('12', '40');
    // 40 × 12 with a couple left: set 2 stays at 40 for 10 reps instead of 8.
    expect(screen.getByText(/2 more reps than planned/)).toBeTruthy();
    expect(screen.getByText(/Build-up set next/)).toBeTruthy();
    expect(seconds()).toBe('1:30');

    fireEvent.click(screen.getByRole('button', { name: 'Add 15 seconds' }));
    expect(seconds()).toBe('1:45');
    expect(JSON.parse(localStorage.getItem('vybe.move.restAdjust.v1')!)).toEqual({ 'dumbbell-romanian-deadlift': 15 });
    expect(screen.getByText(/Includes your \+15 s/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '3:00' }));
    expect(seconds()).toBe('3:00');
    expect(screen.getByRole('button', { name: '3:00' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Use VYBE’s time/ }));
    expect(seconds()).toBe('1:30');
    expect(localStorage.getItem('vybe.move.restAdjust.v1')).toBe('{}');
    fireEvent.click(screen.getByRole('button', { name: 'Take off 15 seconds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restart rest timer' }));
    expect(seconds()).toBe('1:15');

    fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }));
    expect(screen.getByText('Up from 8 to 10 reps after your last set.')).toBeTruthy();
    expect((screen.getByLabelText('Reps completed') as HTMLInputElement).placeholder).toBe('10');
  });
});
