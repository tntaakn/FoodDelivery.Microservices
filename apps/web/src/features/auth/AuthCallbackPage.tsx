import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { APP_FLAVOR, APP_META, ROLE_META } from '@/lib/constants';
import { completeKeycloakAuth } from '@/lib/keycloak';
import { useStore } from '@/store/useStore';
import { Button, EmptyState, Spinner } from '@/components/ui';

type CallbackState =
  | { status: 'loading' }
  | { status: 'error'; message: string };

export function AuthCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const login = useStore((s) => s.login);
  const [state, setState] = useState<CallbackState>({ status: 'loading' });
  const handledRef = useRef(false);
  const activeRef = useRef(false);

  useEffect(() => {
    activeRef.current = true;
    if (handledRef.current) {
      return () => {
        activeRef.current = false;
      };
    }

    handledRef.current = true;
    completeKeycloakAuth(location.search)
      .then(({ user, expectedRole, returnPath }) => {
        if (!user.roles.includes(expectedRole)) {
          throw new Error(
            `Tài khoản này không có vai trò ${ROLE_META[expectedRole].label}.`,
          );
        }
        if (!activeRef.current) return;
        login(user);
        void useStore.getState().client.getMyProfile().catch(() => undefined);
        navigate(returnPath, { replace: true });
      })
      .catch((error) => {
        if (activeRef.current) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Không đăng nhập được bằng Keycloak.',
          });
        }
      });

    return () => {
      activeRef.current = false;
    };
  }, [location.search, login, navigate]);

  if (state.status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <EmptyState
          title="Đăng nhập Keycloak không thành công"
          description={state.message}
          action={<Button onClick={() => navigate('/login', { replace: true })}>Quay lại đăng nhập</Button>}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
      <div className="flex items-center gap-2">
        <Spinner />
        Đang hoàn tất đăng nhập {APP_META[APP_FLAVOR].label}
      </div>
    </div>
  );
}
