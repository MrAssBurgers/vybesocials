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

describe('set-to-set weights in a live workout', () => {
  it('sets the next set from the one just logged and opens it at that weight', () => {
    const session = beginSets(createSession({ id: 'live', routine: 'A', readiness: 'ready', minutes: 45, experience: 'regular', unit: 'lb', youth: false,
      custom: [{ exerciseId: 'leg-press', sets: 3, target: 8 }] }));
    render(<Fixture initial={session} youth={false}/>);
    fireEvent.change(screen.getByLabelText('Reps completed'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText(/Load \(lb/), { target: { value: '140' } });
    fireEvent.click(screen.getByRole('radio', { name: /Easy/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));

    expect(screen.getByText('160 lb × 8').closest('p')?.textContent).toBe('Next set160 lb × 8');
    expect(screen.getByText('160 lb × 8')).toBeTruthy();
    expect(screen.getByText(/that weight is too light for 8 reps/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Skip rest' }));
    expect((screen.getByLabelText(/Weight \(lb/) as HTMLInputElement).value).toBe('160');
    expect(screen.getByText('This set')).toBeTruthy();
  });
});
