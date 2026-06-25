import { KeyRound, ShieldCheck, UserPlus, UtensilsCrossed } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { APP_FLAVOR, APP_META, ROLE_META } from '@/lib/constants';
import { continueKeycloakLogin, startKeycloakAuth } from '@/lib/keycloak';
import type { Role } from '@/lib/types';
import { useStore } from '@/store/useStore';
import { Badge, Button } from '@/components/ui';

const KEYCLOAK_ACCOUNTS: Record<Role, { username: string; password: string }> = {
  admin: { username: 'admin', password: 'admin123' },
  customer: { username: 'lan', password: 'customer123' },
  restaurant: { username: 'pho1979', password: 'restaurant123' },
  shipper: { username: 'shipperhung', password: 'shipper123' },
};

export function LoginScreen() {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useStore((s) => s.toast);
  const app = APP_META[APP_FLAVOR];
  const appRole = app.role;
  const keycloakAccount = KEYCLOAK_ACCOUNTS[appRole];
  const [pending, setPending] = useState<'login' | 'register' | null>(null);
  const continuedRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('kc_continue') !== '1' || continuedRef.current) return;
    continuedRef.current = true;
    setPending('login');
    continueKeycloakLogin().catch(() => {
      setPending(null);
      navigate('/login', { replace: true });
      toast('error', 'Không thể tiếp tục đăng nhập Keycloak. Hãy bấm đăng nhập lại.');
    });
  }, [location.search, navigate, toast]);

  const beginKeycloak = (mode: 'login' | 'register') => {
    setPending(mode);
    // Pass the current id_token (if any) so the login-time logout hop is silent.
    const idTokenHint = useStore.getState().auth?.idToken;
    startKeycloakAuth(mode, appRole, app.home, idTokenHint).catch(() => {
      setPending(null);
      toast('error', 'Không mở được Keycloak. Hãy kiểm tra docker compose đã chạy.');
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-brand-50 via-white to-sky-50 lg:flex-row">
      {/* Hero */}
      <div className="flex flex-col justify-center gap-6 px-8 py-12 lg:w-1/2 lg:px-16">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-lg">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">FoodFlow</h1>
            <p className="text-sm text-slate-500">{app.label} · localhost:{app.port}</p>
          </div>
        </div>
        <p className="max-w-md text-slate-600">
          Đăng nhập với vai trò <b>{ROLE_META[appRole].label}</b> để vào đúng app đang chạy trên
          cổng này.
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge tone="violet" dot>api-gateway</Badge>
          <Badge tone="emerald" dot>restaurant-service</Badge>
          <Badge tone="brand" dot>cart-service</Badge>
          <Badge tone="amber" dot>order-service</Badge>
          <Badge tone="orange" dot>RabbitMQ</Badge>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4" />
          Luôn gọi <b className="mx-1 text-slate-600">api-gateway local</b> — hãy bật backend trước khi thao tác.
        </div>
      </div>

      {/* Login panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
          <h2 className="text-lg font-semibold text-slate-900">Đăng nhập {ROLE_META[appRole].short}</h2>
          <p className="mt-0.5 text-sm text-slate-500">Mỗi frontend chỉ mở đúng một vai trò.</p>

          <div className="mt-4 space-y-3">
            <Button block onClick={() => beginKeycloak('login')} loading={pending === 'login'}>
              <KeyRound className="h-4 w-4" />
              Đăng nhập bằng Keycloak
            </Button>
            {appRole === 'customer' && (
              <Button
                block
                variant="outline"
                onClick={() => beginKeycloak('register')}
                loading={pending === 'register'}
              >
                <UserPlus className="h-4 w-4" />
                Đăng ký khách hàng
              </Button>
            )}
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <div className="font-medium text-slate-700">Tài khoản mẫu Keycloak</div>
              <div className="mt-1 font-mono">
                {keycloakAccount.username} / {keycloakAccount.password}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
