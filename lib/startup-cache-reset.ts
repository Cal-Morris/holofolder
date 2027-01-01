// Leave room for the 30s browser inventory request and 15s server read budget.
export const CHECKED_STARTUP_TIMEOUT_MS = 45_000;
export const CHECKED_STARTUP_TIMEOUT_ERROR = `Account and storage startup timed out after ${CHECKED_STARTUP_TIMEOUT_MS / 1000} seconds`;

const STARTUP_RESET_KEY = 'holofolder-startup-reset-v2';

/** A hung storage transaction can be released by reloading. Only retry when the guard survives reload. */
export function claimStartupRetry(getStorage = (): Pick<Storage, 'getItem' | 'setItem'> => window.sessionStorage) {
  try {
    const storage = getStorage();
    if (storage.getItem(STARTUP_RESET_KEY)) return false;
    storage.setItem(STARTUP_RESET_KEY, '1');
    return storage.getItem(STARTUP_RESET_KEY) === '1';
  } catch {
    return false;
  }
}
