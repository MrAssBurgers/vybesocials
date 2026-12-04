import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CoachRecipeCard, CoachSources, CoachWorkoutCard, cleanSavedRecipes } from './CoachCards';

describe('GymBro agent cards', () => {
  it('shows a coach workout with sets and targets, and starts or saves it', () => {
    const onStart = vi.fn(), onSave = vi.fn();
    render(<CoachWorkoutCard busy={false} saved={false} onStart={onStart} onSave={onSave} workout={{ title: 'Upper body', routine: 'A', minutes: 30,
      exercises: [{ exerciseId: 'dumbbell-bench-press', sets: 3, target: 10, note: 'Control the lowering' }, { exerciseId: 'forearm-plank', sets: 2, target: 30, note: '' }] }}/>);
    expect(screen.getByText('Dumbbell bench press')).toBeInTheDocument();
    expect(screen.getByText('3 × 10')).toBeInTheDocument();
    expect(screen.getByText('2 × 30 s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /start workout/i }));
    fireEvent.click(screen.getByRole('button', { name: /save to my plan/i }));
    expect(onStart).toHaveBeenCalledOnce();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('shows a recipe with an allergy reminder and https sources only', () => {
    render(<><CoachRecipeCard allergies recipe={{ name: 'Egg wrap', minutes: 10, servings: 1, ingredients: [{ item: 'Eggs', amount: '2' }], steps: ['Scramble the eggs.'], tags: ['High protein'] }} onSave={() => {}}/>
      <CoachSources sources={[{ uri: 'https://www.example.org/a', title: 'Guide' }]}/></>);
    expect(screen.getByText(/read every label/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /guide/i })).toHaveAttribute('href', 'https://www.example.org/a');
  });

  it('ignores malformed saved recipes', () => {
    expect(cleanSavedRecipes({ items: [null, { name: 'X' }, { name: 'Oats', ingredients: [{ item: 'Oats', amount: '40 g' }], steps: ['Soak.'] }] }))
      .toEqual([expect.objectContaining({ name: 'Oats' })]);
  });
});
