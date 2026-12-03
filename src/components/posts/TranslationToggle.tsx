import { Languages } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Small "Translated from Spanish · See original" line under a translated caption. */
export function TranslationToggle({ state, className }: {
  state: { translated: boolean; showingOriginal: boolean; fromLanguage: string | null; toggle: () => void };
  className?: string;
}) {
  if (!state.translated) return null;
  return (
    <button
      type="button"
      onClick={(event) => { event.stopPropagation(); state.toggle(); }}
      className={cn('mt-1 inline-flex min-h-[28px] items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground', className)}
    >
      <Languages className="h-3.5 w-3.5" aria-hidden />
      {state.showingOriginal
        ? 'See translation'
        : <>Translated{state.fromLanguage ? ` from ${state.fromLanguage}` : ''} · <span className="underline-offset-2 hover:underline">See original</span></>}
    </button>
  );
}
