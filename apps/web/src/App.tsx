import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { APP_FLAVOR, APP_META } from '@/lib/constants';
import { useStore } from '@/store/useStore';
import { AppShell } from '@/components/layout/AppShell';
import { Button, EmptyState } from '@/components/ui';
import { Toaster } from '@/components/ui/Toaster';
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { useTokenAutoRefresh } from '@/features/auth/useTokenAutoRefresh';
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage';
import { ChatPage } from '@/features/chat';
import { SystemPage } from '@/features/system/SystemPage';
import {
  CartPage,
  OrderDetailPage,
  OrdersPage,
  RestaurantListPage,
  RestaurantMenuPage,
} from '@/features/customer';
import {
  IncomingOrdersPage,
  MenuManagerPage,
  RestaurantDashboardPage,
} from '@/features/restaurant';
import { ActiveDeliveriesPage, AvailableDeliveriesPage } from '@/features/shipper';

function hasKeycloakSession(auth: ReturnType<typeof useStore.getState>['auth']): boolean {
  return typeof auth?.accessToken === 'string' && auth.accessToken.length > 0;
}

function hasAppSession(auth: ReturnType<typeof useStore.getState>['auth']): boolean {
  return hasKeycloakSession(auth) && auth?.roles.includes(APP_META[APP_FLAVOR].role) === true;
}

function HomeRedirect() {
  const auth = useStore((s) => s.auth);
  return <Navigate to={hasAppSession(auth) ? APP_META[APP_FLAVOR].home : '/login'} replace />;
}

function RequireAuth({ children }: { children: ReactElement }): ReactElement {
  const auth = useStore((s) => s.auth);
  if (!hasAppSession(auth)) return <Navigate to="/login" replace />;
  return children;
}

function NotFound() {
  return (
    <EmptyState
      title="Không tìm thấy trang"
      description="Đường dẫn không tồn tại."
      action={
        <a href="/">
          <Button variant="outline">Về trang chủ</Button>
        </a>
      }
    />
  );
}

export default function App() {
  const auth = useStore((s) => s.auth);
  const hasAppRole = hasAppSession(auth);
  useTokenAutoRefresh();

  return (
    <>
      <Routes>
        <Route path="/auth/callback" element={<AuthCallbackPage />} />

        <Route
          path="/login"
          element={auth && hasAppRole ? <Navigate to={APP_META[APP_FLAVOR].home} replace /> : <LoginScreen />}
        />

        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/" element={<HomeRedirect />} />

          {/* Customer */}
          {APP_FLAVOR === 'customer' && (
            <>
              <Route path="/customer" element={<RestaurantListPage />} />
              <Route path="/customer/restaurants/:restaurantId" element={<RestaurantMenuPage />} />
              <Route path="/customer/cart" element={<CartPage />} />
              <Route path="/customer/orders" element={<OrdersPage />} />
              <Route path="/customer/orders/:orderId" element={<OrderDetailPage />} />
              <Route path="/customer/messages" element={<ChatPage />} />
            </>
          )}

          {/* Restaurant */}
          {APP_FLAVOR === 'restaurant' && (
            <>
              <Route path="/restaurant" element={<RestaurantDashboardPage />} />
              <Route path="/restaurant/menu" element={<MenuManagerPage />} />
              <Route path="/restaurant/orders" element={<IncomingOrdersPage />} />
              <Route path="/restaurant/messages" element={<ChatPage />} />
            </>
          )}

          {/* Shipper */}
          {APP_FLAVOR === 'shipper' && (
            <>
              <Route path="/shipper" element={<AvailableDeliveriesPage />} />
              <Route path="/shipper/active" element={<ActiveDeliveriesPage />} />
              <Route path="/shipper/messages" element={<ChatPage />} />
            </>
          )}

          {/* System tracking */}
          {APP_FLAVOR === 'system' && (
            <>
              <Route path="/system" element={<SystemPage />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
            </>
          )}

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>

      <Toaster />
    </>
  );
}
