import { cn } from '@/lib/utils';

/** Small pill marking a feature that is open to everyone but still in beta. */
export function BetaBadge({ className }: { className?: string }) {
  return (<>
    <span className="sr-only"> (beta)</span>
    <span aria-hidden="true" className={cn(
      'inline-flex shrink-0 items-center rounded-full border border-primary/40 bg-primary/15 px-1.5 py-px text-[0.625rem] font-bold uppercase leading-4 tracking-wide text-primary',
      className,
    )}>
      Beta
    </span>
  </>);
}
