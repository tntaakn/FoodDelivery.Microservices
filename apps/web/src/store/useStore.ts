import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_GATEWAY_URL, LS_KEYS } from '@/lib/constants';
import { nextSeq } from '@/lib/ids';
import { KeycloakTokenError, keycloakLogoutUrl, refreshKeycloakAuth } from '@/lib/keycloak';
import type { AuthUser, CartView } from '@/lib/types';
import { ApiClient } from '@/services/apiClient';
import type { ApiRuntime } from '@/services/context';
import { type ActivityEntry, type ActivityInput, makeEntry, type ServiceStatus } from '@/services/eventLog';

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
}

const ACTIVITY_CAP = 250;

interface StoreState {
  /* settings */
  gatewayUrl: string;

  /* identity */
  auth: AuthUser | null;

  /* restaurant console context */
  selectedRestaurantId: string | null;

  /* observability */
  activity: ActivityEntry[];
  serviceStatus: Record<string, ServiceStatus>;
  pulses: Record<string, number>;

  /* ui */
  toasts: Toast[];
  cart: CartView | null;

  /* data layer */
  client: ApiClient;

  /* actions */
  setGatewayUrl: (url: string) => void;
  login: (user: AuthUser) => void;
  logout: () => void;
  refreshAuth: () => Promise<AuthUser | null>;
  setSelectedRestaurant: (id: string | null) => void;
  clearActivity: () => void;
  toast: (kind: ToastKind, message: string) => void;
  dismissToast: (id: string) => void;
  setCart: (cart: CartView | null) => void;
  refreshCart: () => Promise<void>;
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => {
      // Single-flight refresh shared by every caller (background timer, proactive
      // pre-request check, and 401 retry). Without this, concurrent refreshes can
      // reuse a rotating refresh token and Keycloak revokes the whole session.
      let refreshInFlight: Promise<AuthUser | null> | null = null;

      // The runtime reads fresh state via get() so the single ApiClient instance
      // always sees the current auth/settings, and writes through actions.
      const rt: ApiRuntime = {
        getGatewayUrl: () => get().gatewayUrl,
        getAuth: () => get().auth,
        refreshAuth: () => get().refreshAuth(),
        log: (input: ActivityInput) =>
          set((s) => ({ activity: [makeEntry(input), ...s.activity].slice(0, ACTIVITY_CAP) })),
        pulse: (id: string) => set((s) => ({ pulses: { ...s.pulses, [id]: Date.now() } })),
        setServiceStatus: (id: string, status: ServiceStatus) =>
          set((s) => ({ serviceStatus: { ...s.serviceStatus, [id]: status } })),
      };
      const client = new ApiClient(rt);

      return {
        gatewayUrl: import.meta.env.VITE_GATEWAY_URL ?? DEFAULT_GATEWAY_URL,
        auth: null,
        selectedRestaurantId: null,
        activity: [],
        serviceStatus: {},
        pulses: {},
        toasts: [],
        cart: null,
        client,

        setGatewayUrl: (gatewayUrl) => set({ gatewayUrl }),

        login: (auth) => set({ auth }),
        logout: () => {
          const idToken = get().auth?.idToken;
          set({ auth: null, cart: null });
          // Always clear the Keycloak SSO session so the next login is clean and
          // can switch accounts. id_token_hint (when present) makes it silent;
          // without it Keycloak may show its logout page once, but the SSO session
          // is still cleared either way.
          window.location.assign(keycloakLogoutUrl(idToken));
        },
        refreshAuth: async () => {
          if (refreshInFlight) return refreshInFlight;
          const run = async (): Promise<AuthUser | null> => {
            const auth = get().auth;
            if (!auth?.refreshToken) return null;
            try {
              const refreshed = await refreshKeycloakAuth(auth);
              // If logout (or a different login) happened while we were awaiting
              // Keycloak, do not resurrect the session we just refreshed.
              if (get().auth?.refreshToken !== auth.refreshToken) return null;
              set({ auth: refreshed });
              return refreshed;
            } catch (error) {
              if (error instanceof KeycloakTokenError && error.transient) {
                // Network/timeout/5xx/429: keep the session and let the caller or
                // the background timer retry instead of logging the user out.
                return get().auth;
              }
              // invalid_grant: refresh token is dead. Clear only if this is still
              // the same session (guard against a concurrent logout/login).
              if (get().auth?.refreshToken === auth.refreshToken) {
                set({ auth: null, cart: null });
              }
              return null;
            }
          };
          refreshInFlight = run().finally(() => {
            refreshInFlight = null;
          });
          return refreshInFlight;
        },

        setSelectedRestaurant: (selectedRestaurantId) => set({ selectedRestaurantId }),

        clearActivity: () => set({ activity: [] }),

        toast: (kind, message) =>
          set((s) => ({ toasts: [...s.toasts, { id: nextSeq('toast'), kind, message }] })),
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

        setCart: (cart) => set({ cart }),
        refreshCart: async () => {
          if (!get().auth) {
            set({ cart: null });
            return;
          }
          try {
            const cart = await get().client.getCart();
            set({ cart });
          } catch {
            /* keep last known cart on transient failures */
          }
        },

      };
    },
    {
      name: LS_KEYS.settings,
      merge: (persisted, current) => {
        const persistedState = (persisted ?? {}) as Partial<StoreState> & {
          jwtSecret?: unknown;
          mode?: unknown;
        };
        const { auth, ...rest } = persistedState;
        delete rest.jwtSecret;
        delete rest.mode;
        return {
          ...current,
          ...rest,
          auth: hasPersistableKeycloakSession(auth) ? auth : null,
        };
      },
      partialize: (s) => ({
        gatewayUrl: s.gatewayUrl,
        auth: s.auth,
        selectedRestaurantId: s.selectedRestaurantId,
      }),
    },
  ),
);

/* ── stable selector hooks (avoid re-render churn) ─────────────────────────── */

export const useClient = () => useStore((s) => s.client);
export const useAuth = () => useStore((s) => s.auth);
export const useToastApi = () => useStore((s) => s.toast);

function hasPersistableKeycloakSession(auth: unknown): auth is AuthUser {
  if (typeof auth !== 'object' || auth === null || !('accessToken' in auth)) {
    return false;
  }
  const accessToken = (auth as { accessToken?: unknown }).accessToken;
  const refreshToken = (auth as { refreshToken?: unknown }).refreshToken;
  return (
    typeof accessToken === 'string' &&
    accessToken.length > 0 &&
    typeof refreshToken === 'string' &&
    refreshToken.length > 0
  );
}
