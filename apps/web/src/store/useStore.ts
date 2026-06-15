import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_GATEWAY_URL, DEFAULT_JWT_SECRET, LS_KEYS } from '@/lib/constants';
import { nextSeq } from '@/lib/ids';
import type { AuthUser, CartView, DataSourceMode } from '@/lib/types';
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
  mode: DataSourceMode;
  gatewayUrl: string;
  jwtSecret: string;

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
  setMode: (mode: DataSourceMode) => void;
  setGatewayUrl: (url: string) => void;
  setJwtSecret: (secret: string) => void;
  login: (user: AuthUser) => void;
  logout: () => void;
  setSelectedRestaurant: (id: string | null) => void;
  clearActivity: () => void;
  toast: (kind: ToastKind, message: string) => void;
  dismissToast: (id: string) => void;
  setCart: (cart: CartView | null) => void;
  refreshCart: () => Promise<void>;
  resetDemo: () => void;
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => {
      // The runtime reads fresh state via get() so the single ApiClient instance
      // always sees the current mode/auth/settings, and writes through actions.
      const rt: ApiRuntime = {
        getMode: () => get().mode,
        getGatewayUrl: () => get().gatewayUrl,
        getJwtSecret: () => get().jwtSecret,
        getAuth: () => get().auth,
        log: (input: ActivityInput) =>
          set((s) => ({ activity: [makeEntry(input), ...s.activity].slice(0, ACTIVITY_CAP) })),
        pulse: (id: string) => set((s) => ({ pulses: { ...s.pulses, [id]: Date.now() } })),
        setServiceStatus: (id: string, status: ServiceStatus) =>
          set((s) => ({ serviceStatus: { ...s.serviceStatus, [id]: status } })),
      };
      const client = new ApiClient(rt);

      return {
        mode: 'mock',
        gatewayUrl: import.meta.env.VITE_GATEWAY_URL ?? DEFAULT_GATEWAY_URL,
        jwtSecret: DEFAULT_JWT_SECRET,
        auth: null,
        selectedRestaurantId: null,
        activity: [],
        serviceStatus: {},
        pulses: {},
        toasts: [],
        cart: null,
        client,

        setMode: (mode) => set({ mode }),
        setGatewayUrl: (gatewayUrl) => set({ gatewayUrl }),
        setJwtSecret: (jwtSecret) => set({ jwtSecret }),

        login: (auth) => set({ auth }),
        logout: () => set({ auth: null, cart: null }),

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

        resetDemo: () => {
          get().client.resetDemoData();
          set({ cart: null });
          get().toast('info', 'Đã nạp lại dữ liệu demo.');
        },
      };
    },
    {
      name: LS_KEYS.settings,
      partialize: (s) => ({
        mode: s.mode,
        gatewayUrl: s.gatewayUrl,
        jwtSecret: s.jwtSecret,
        auth: s.auth,
        selectedRestaurantId: s.selectedRestaurantId,
      }),
    },
  ),
);

/* ── stable selector hooks (avoid re-render churn) ─────────────────────────── */

export const useClient = () => useStore((s) => s.client);
export const useAuth = () => useStore((s) => s.auth);
export const useMode = () => useStore((s) => s.mode);
export const useToastApi = () => useStore((s) => s.toast);
