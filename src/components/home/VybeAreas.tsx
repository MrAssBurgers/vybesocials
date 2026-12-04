import { Dumbbell, Layers, Users } from 'lucide-react';
import { readAreaPreference, type AreaPreference } from '@/features/move/fitnessDay';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { BetaBadge } from '@/components/ui/beta-badge';

const areas = [
  { path: '/home', label: 'Social', detail: 'Feed and stories', icon: Users },
  { path: '/workout', label: 'Fitness', detail: 'Guided workouts', icon: Dumbbell },
] as const;

export type AreaPath = typeof areas[number]['path'];

export function AreaSwitch() {
  return (
    <nav aria-label="VYBE areas" className="inline-flex max-w-full rounded-full border border-border bg-muted/60 p-1">
      {areas.map(({ path, label, icon: Icon }) => (
        <NavLink key={path} to={path} end className={({ isActive }) => cn(
          'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold motion-safe:transition-colors motion-safe:duration-200 motion-safe:active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isActive ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
        )}>
          <Icon className="size-4 shrink-0" aria-hidden />{label}{path === '/workout' && <BetaBadge />}
        </NavLink>
      ))}
    </nav>
  );
}

const preferences = [
  { id: 'social', label: 'Social', detail: 'Feed and stories', icon: Users },
  { id: 'fitness', label: 'Fitness', detail: 'Workouts and food', icon: Dumbbell },
  { id: 'both', label: 'Both', detail: 'Switch any time', icon: Layers },
] as const;

export const areaPathFor = (preference: AreaPreference): AreaPath => preference === 'fitness' ? '/workout' : '/home';

export function markAreaOpened() { try { sessionStorage.setItem('vybe.area.opened', '1'); } catch { /* Optional. */ } }

/** Opens Fitness first for people who chose it, once per app session, so the switch back to Social still works. */
export function shouldOpenFitnessFirst(uid: string | undefined): boolean {
  try {
    if (!uid || sessionStorage.getItem('vybe.area.opened')) return false;
    sessionStorage.setItem('vybe.area.opened', '1');
    return readAreaPreference(uid) === 'fitness';
  } catch { return false; }
}

export function StartingAreaPicker({ value, onChange, legend = 'Where do you want to start?' }: { value: AreaPreference; onChange: (preference: AreaPreference) => void; legend?: string }) {
  return (
    <fieldset>
      <legend className="mb-3 text-lg font-bold">{legend}</legend>
      <div className="grid grid-cols-3 gap-2">
        {preferences.map(({ id: path, label, detail, icon: Icon }) => (
          <label key={path} className="relative cursor-pointer">
            <input className="peer sr-only" name="starting-area" type="radio" value={path}
              checked={value === path} onChange={() => onChange(path)} />
            <span className="flex h-full flex-col items-start rounded-2xl border-2 border-border bg-card p-3 motion-safe:transition-all motion-safe:duration-200 motion-safe:peer-checked:-translate-y-0.5 peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2">
              <Icon className="mb-2 size-5 text-primary" aria-hidden />
              <strong className="inline-flex items-center gap-1.5">{label}{path === 'fitness' && <BetaBadge />}</strong>
              <span className="text-sm text-muted-foreground">{detail}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
