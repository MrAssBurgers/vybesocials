const SUPPORT_EMAIL = 'vybesocial.info@gmail.com';

/** Renewal and cancellation terms. Keep directly above the subscribe button. */
export function RenewalTerms({ id, planName, monthlyPrice }: { id: string; planName: string; monthlyPrice: number }) {
  if (!(monthlyPrice > 0)) return null;
  return (
    <p id={id} className="text-xs text-foreground leading-relaxed">
      <strong>${monthlyPrice.toFixed(2)} every month, renewing automatically until you cancel.</strong>{' '}
      Cancel any time before your next renewal by emailing{' '}
      <a className="text-primary underline" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Cancel my ${planName} plan`)}`}>{SUPPORT_EMAIL}</a>.
      {' '}By subscribing you agree to these terms.
    </p>
  );
}
