import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import {
  autoTranslateCaptionsEnabled, cachedCaptionTranslation, captionNeedsTranslation, translateCaption, viewerCaptionLanguage,
} from '@/lib/captionTranslation';

export function useAutoTranslateSetting() {
  const [on, setOn] = useState(autoTranslateCaptionsEnabled);
  useEffect(() => {
    const sync = () => setOn(autoTranslateCaptionsEnabled());
    window.addEventListener('vybe:auto-translate', sync);
    return () => window.removeEventListener('vybe:auto-translate', sync);
  }, []);
  return on;
}

function languageName(code: string, viewer: string) {
  try { return new Intl.DisplayNames([viewer], { type: 'language' }).of(code) || code.toUpperCase(); } catch { return code.toUpperCase(); }
}

/**
 * Shows a post caption in the viewer's app language. The translation replaces the
 * caption when it arrives; `toggle` flips back to the original as written.
 */
export function useCaptionTranslation(text: string | null | undefined) {
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const auto = useAutoTranslateSetting();
  const target = viewerCaptionLanguage(i18n.resolvedLanguage || i18n.language);
  const source = (text ?? '').trim();
  const enabled = auto && !!user && !!target && captionNeedsTranslation(source);
  const query = useQuery({
    queryKey: ['caption-translation', target, source],
    queryFn: () => translateCaption(source, target!),
    enabled,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    initialData: () => (enabled ? cachedCaptionTranslation(source, target!) : undefined),
  });
  const [showOriginal, setShowOriginal] = useState(false);
  const translation = enabled ? query.data : null;
  const translated = !!translation?.text;
  return useMemo(() => ({
    text: translated && !showOriginal ? translation!.text! : (text ?? ''),
    translated,
    showingOriginal: showOriginal,
    fromLanguage: translated && translation?.lang && target ? languageName(translation.lang, target) : null,
    toggle: () => setShowOriginal(value => !value),
  }), [translated, showOriginal, translation, text, target]);
}
