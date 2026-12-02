export type RestTimerCheckpoint =
  | { state: 'running'; durationMs: number; endsAtMs: number }
  | { state: 'paused'; durationMs: number; remainingMs: number };

export function startRestTimer(durationMs: number): RestTimerCheckpoint {
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
    throw new RangeError('Rest duration must be a positive number of milliseconds');
  }
  return { state: 'running', durationMs, endsAtMs: Date.now() + durationMs };
}

export function restRemainingMs(timer: RestTimerCheckpoint, now: number) {
  const remaining = timer.state === 'paused' ? timer.remainingMs : timer.endsAtMs - now;
  return Math.max(0, Math.min(timer.durationMs, remaining));
}
