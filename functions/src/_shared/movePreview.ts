// Canonical Firebase Auth account from the founder migration. Never use a profile ID or a display role.
// Fitness is open to every signed-in account as a public beta (December 3, 2026).
export const MOVE_OWNER_PREVIEW = false;
export function canUseMove(uid: unknown) {
  return typeof uid === 'string' && uid.length > 0 &&
    (!MOVE_OWNER_PREVIEW || uid === '703760a8-1245-4fc1-b242-32619ecc0ef3');
}
