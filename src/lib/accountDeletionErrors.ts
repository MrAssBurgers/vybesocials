/** Keep transport codes and infrastructure details out of the deletion controls. */
export function accountDeletionError(error: { name?: string; code?: string; message?: string }): string {
  const code = (error.code || error.name || '').replace(/^functions\//, '');
  if (code === 'unauthenticated') return 'Your session could not be verified. Sign in again, then retry deletion status.';
  if (code === 'permission-denied') return 'Deletion access could not be verified. Retry, or contact support for help with your request.';
  if (['internal', 'unknown', 'unavailable', 'not-found', 'unimplemented', 'deadline-exceeded', 'resource-exhausted'].includes(code)
    || /^(internal|unknown)(\s*\[\d+\])?$/i.test(error.message || '')) {
    return 'The account deletion service is unavailable. Retry shortly, or contact support to request deletion. No change has been confirmed.';
  }
  return error.message || 'Deletion status could not be loaded. Retry, or contact support for help.';
}
