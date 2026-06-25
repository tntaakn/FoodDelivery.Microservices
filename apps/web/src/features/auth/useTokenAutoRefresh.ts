import { useEffect } from 'react';
import { useStore } from '@/store/useStore';

const REFRESH_SKEW_MS = 30_000; // refresh ~30s before the access token expires
const RETRY_DELAY_MS = 15_000; // after a transient failure, try again soon
const MIN_DELAY_MS = 1_000; // never busy-loop if we are already past the skew

/**
 * Keeps the Keycloak access token fresh in the background while the app is open.
 *
 * The reactive refresh in RealClient only fires when a protected request is made,
 * so an idle user could cross the access-token/SSO lifespan and get logged out on
 * the next click. This timer refreshes proactively, which also resets Keycloak's
 * SSO idle timer, so the session stays alive as long as the tab is open.
 *
 * A transient refresh failure (network/timeout/5xx) does NOT clear the session
 * (see store.refreshAuth); we just retry shortly. Only a definitive rejection
 * (invalid_grant) clears auth, which flips `loggedIn` and tears this loop down.
 */
export function useTokenAutoRefresh(): void {
  const loggedIn = useStore((s) => Boolean(s.auth?.refreshToken));

  useEffect(() => {
    if (!loggedIn) return;

    let timer: number | undefined;
    let cancelled = false;

    const tick = async (): Promise<void> => {
      if (cancelled) return;
      const auth = useStore.getState().auth;
      if (!auth?.refreshToken) return; // logged out elsewhere; loop will restart on next login

      const expiresAt = auth.accessTokenExpiresAt ?? 0;
      const waitUntilRefresh = expiresAt - REFRESH_SKEW_MS - Date.now();
      if (waitUntilRefresh > MIN_DELAY_MS) {
        timer = window.setTimeout(() => void tick(), waitUntilRefresh);
        return;
      }

      const result = await useStore.getState().refreshAuth();
      if (cancelled) return;
      if (!result) return; // definitive logout: store cleared auth, effect tears down

      // A new auth object means the refresh succeeded; the same reference means a
      // transient failure returned the existing session — so retry sooner.
      const succeeded = result !== auth;
      const nextExpiry = result.accessTokenExpiresAt ?? Date.now() + RETRY_DELAY_MS;
      const nextDelay = succeeded
        ? Math.max(MIN_DELAY_MS, nextExpiry - REFRESH_SKEW_MS - Date.now())
        : RETRY_DELAY_MS;
      timer = window.setTimeout(() => void tick(), nextDelay);
    };

    void tick();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [loggedIn]);
}
