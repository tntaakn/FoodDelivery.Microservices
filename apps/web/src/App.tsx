import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ROLE_META } from '@/lib/constants';
import { useStore } from '@/store/useStore';
import { AppShell } from '@/components/layout/AppShell';
import { Button, EmptyState } from '@/components/ui';
import { Toaster } from '@/components/ui/Toaster';
import { LoginScreen } from '@/features/auth/LoginScreen';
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

function HomeRedirect() {
  const auth = useStore((s) => s.auth);
  return <Navigate to={auth ? ROLE_META[auth.roles[0]].home : '/login'} replace />;
}

function RequireAuth({ children }: { children: ReactElement }): ReactElement {
  const auth = useStore((s) => s.auth);
  if (!auth) return <Navigate to="/login" replace />;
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

  return (
    <>
      <Routes>
        <Route
          path="/login"
          element={auth ? <Navigate to={ROLE_META[auth.roles[0]].home} replace /> : <LoginScreen />}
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
          <Route path="/customer" element={<RestaurantListPage />} />
          <Route path="/customer/restaurants/:restaurantId" element={<RestaurantMenuPage />} />
          <Route path="/customer/cart" element={<CartPage />} />
          <Route path="/customer/orders" element={<OrdersPage />} />
          <Route path="/customer/orders/:orderId" element={<OrderDetailPage />} />

          {/* Restaurant */}
          <Route path="/restaurant" element={<RestaurantDashboardPage />} />
          <Route path="/restaurant/menu" element={<MenuManagerPage />} />
          <Route path="/restaurant/orders" element={<IncomingOrdersPage />} />

          {/* Shipper */}
          <Route path="/shipper" element={<AvailableDeliveriesPage />} />
          <Route path="/shipper/active" element={<ActiveDeliveriesPage />} />

          {/* Shared */}
          <Route path="/system" element={<SystemPage />} />

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>

      <Toaster />
    </>
  );
}
