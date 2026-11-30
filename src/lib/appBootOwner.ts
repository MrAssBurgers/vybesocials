/** Stable across the hashed entry, recovery alias and separate module instances. */
export function claimAppBoot(): boolean {
  const page = window as Window & { __VYBE_BOOT_OWNER__?: boolean };
  if (page.__VYBE_BOOT_OWNER__) return false;
  page.__VYBE_BOOT_OWNER__ = true;
  return true;
}
