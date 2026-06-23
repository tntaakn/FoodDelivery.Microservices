import { Activity, LogOut, Menu, Settings, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { APP_FLAVOR, APP_META, ROLE_META } from '@/lib/constants';
import type { DataSourceMode } from '@/lib/types';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { useStore } from '@/store/useStore';
import { Badge } from '@/components/ui';
import { SettingsModal } from '@/features/settings/SettingsModal';
import { ROLE_ICON, roleFromPath } from './role-icons';

function ModeToggle() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const toast = useStore((s) => s.toast);
  const choose = (m: DataSourceMode) => {
    if (m === mode) return;
    setMode(m);
    toast('info', m === 'live' ? 'Live — cần gateway đang chạy.' : 'Demo — mô phỏng trong trình duyệt.');
  };
  return (
    <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
      {(['mock', 'live'] as DataSourceMode[]).map((m) => (
        <button
          key={m}
          onClick={() => choose(m)}
          className={cn(
            'rounded-md px-2.5 py-1 transition-colors',
            mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700',
          )}
        >
          {m === 'mock' ? 'Demo' : 'Live'}
        </button>
      ))}
    </div>
  );
}

export function Topbar({
  onToggleSidebar,
  onToggleDock,
}: {
  onToggleSidebar: () => void;
  onToggleDock: () => void;
}) {
  const auth = useStore((s) => s.auth);
  const logout = useStore((s) => s.logout);
  const cart = useStore((s) => s.cart);
  const activityCount = useStore((s) => s.activity.length);
  const location = useLocation();
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (!auth) return null;

  const appRole = APP_META[APP_FLAVOR].role;
  const pathRole = roleFromPath(location.pathname);
  const activeRole = pathRole === appRole ? pathRole : appRole;
  const RoleI = ROLE_ICON[activeRole];
  const cartCount = cart?.items.reduce((n, it) => n + it.quantity, 0) ?? 0;
  const isCustomer = APP_FLAVOR === 'customer' && auth.roles.includes('customer');
  const isSystemApp = APP_FLAVOR === 'system';

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3 lg:px-5">
      <button onClick={onToggleSidebar} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden">
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden items-center gap-2 sm:flex">
        <Badge tone={ROLE_META[activeRole].tone} dot>
          <RoleI className="mr-1 h-3 w-3" />
          {ROLE_META[activeRole].label}
        </Badge>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <ModeToggle />

        {isCustomer && (
          <Link
            to="/customer/cart"
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Giỏ hàng"
          >
            <ShoppingCart className="h-5 w-5" />
            {cartCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-semibold text-white">
                {cartCount}
              </span>
            )}
          </Link>
        )}

        {isSystemApp && (
          <button
            onClick={onToggleDock}
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Luồng hệ thống"
            title="Luồng hệ thống"
          >
            <Activity className="h-5 w-5" />
            {activityCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-500 px-1 text-[10px] font-semibold text-white">
                {activityCount > 99 ? '99+' : activityCount}
              </span>
            )}
          </button>
        )}

        <button
          onClick={() => setSettingsOpen(true)}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          aria-label="Cài đặt"
        >
          <Settings className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200 py-1 pl-1 pr-1.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-[11px] font-semibold text-white">
            {initials(auth.name)}
          </span>
          <span className="hidden max-w-28 truncate text-sm font-medium text-slate-700 sm:block">
            {auth.name}
          </span>
          <button
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
            aria-label="Đăng xuất"
            title="Đăng xuất"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </header>
  );
}
