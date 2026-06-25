import { UtensilsCrossed } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { APP_FLAVOR, APP_META, ROLE_META } from '@/lib/constants';
import { NAV, type NavItem } from '@/lib/nav';
import type { Role } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useStore } from '@/store/useStore';
import { TONE_SOLID } from '@/components/ui';
import { ROLE_ICON, roleFromPath } from './role-icons';

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-brand-50 text-brand-700'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        )
      }
    >
      <Icon className="h-4 w-4" />
      {item.label}
    </NavLink>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const auth = useStore((s) => s.auth);
  const location = useLocation();
  const navigate = useNavigate();
  if (!auth) return null;

  const appRole = APP_META[APP_FLAVOR].role;
  const pathRole = roleFromPath(location.pathname);
  const activeRole: Role = pathRole === appRole ? pathRole : appRole;
  const items = NAV[activeRole];

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 transform flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Brand */}
        <div className="flex items-center gap-2 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold text-slate-900">FoodFlow</div>
            <div className="text-[10px] text-slate-400">{APP_META[APP_FLAVOR].label}</div>
          </div>
        </div>

        {/* Role switcher */}
        {auth.roles.length > 1 && (
          <div className="px-3 pb-2">
            <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Vai trò
            </p>
            <div className="flex gap-1">
              {auth.roles.map((r) => {
                const RoleI = ROLE_ICON[r];
                const active = r === activeRole;
                return (
                  <button
                    key={r}
                    onClick={() => {
                      navigate(ROLE_META[r].home);
                      onClose();
                    }}
                    className={cn(
                      'flex flex-1 flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors',
                      active
                        ? cn(TONE_SOLID[ROLE_META[r].tone], 'border-transparent')
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50',
                    )}
                  >
                    <RoleI className="h-4 w-4" />
                    {ROLE_META[r].short}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {ROLE_META[activeRole].label}
          </p>
          {items.map((it) => (
            <NavRow key={it.to} item={it} onNavigate={onClose} />
          ))}

          {APP_FLAVOR !== 'system' && (
            <>
              <div className="!my-3 border-t border-slate-100" />
              <div className="px-2 text-[10px] text-slate-400">System tracking chạy tại :3000</div>
            </>
          )}
        </nav>

        <div className="border-t border-slate-100 px-4 py-3 text-[10px] leading-relaxed text-slate-400">
          DDD · CQRS · VSA · RabbitMQ
          <br />
          gateway · restaurant · cart · order · payment · chat
        </div>
      </aside>
    </>
  );
}
