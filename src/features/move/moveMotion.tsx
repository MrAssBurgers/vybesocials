import { useEffect, useRef, useState } from 'react';

/** True when the person asked for less motion: system setting, Vybe "Reduce motion", or animation speed "None". */
export function motionOff(): boolean {
  if (typeof window === 'undefined') return true;
  const root = document.documentElement;
  if (root.classList.contains('reduce-motion') || root.dataset.animSpeed === 'instant') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** The Design Your Vybe animation speed multiplier (slow 1.5, normal 1, fast 0.6). */
export function motionScale(): number {
  if (typeof window === 'undefined') return 1;
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--anim-speed'));
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/** Counts from the last shown number to the new one. Screen readers and reduced motion get the final value at once. */
export function CountUp({ value, duration = 650, fromZero = false }: { value: number; duration?: number; fromZero?: boolean }) {
  const first = fromZero && value > 0 && !motionOff() ? 0 : value;
  const [shown, setShown] = useState(first);
  const from = useRef(first);
  useEffect(() => {
    // Starts from the number on screen, so a quick second tap carries on instead of jumping back.
    const start = from.current;
    if (start === value || motionOff()) { from.current = value; setShown(value); return; }
    const total = duration * motionScale();
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / total);
      const eased = 1 - Math.pow(1 - t, 3);
      from.current = Math.round(start + (value - start) * eased);
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <span className="mv-count"><span aria-hidden="true">{shown}</span><span className="sr-only">{value}</span></span>;
}

/** A counter that only moves when the person acts, so a key-swapped burst plays on tap and never on first paint. */
export function usePulse(): [number, () => void] {
  const [pulse, setPulse] = useState(0);
  return [pulse, () => setPulse(p => p + 1)];
}
