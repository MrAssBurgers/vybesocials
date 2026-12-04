// Canonical Firebase Auth account from the founder migration. Never use a profile ID or a display role.
// Owner decision (December 4, 2026): Fitness is owner-only again while the full platform is built.
// Keep in step with the owner check in firestore.rules (fitnessPreview). Public availability needs the owner's go-ahead.
export const MOVE_OWNER_PREVIEW = true;
export function canUseMove(uid: unknown) {
  return typeof uid === 'string' && uid.length > 0 &&
    (!MOVE_OWNER_PREVIEW || uid === '703760a8-1245-4fc1-b242-32619ecc0ef3');
}
