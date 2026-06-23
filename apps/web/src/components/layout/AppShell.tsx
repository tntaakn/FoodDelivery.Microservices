import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { APP_FLAVOR } from '@/lib/constants';
import { useStore } from '@/store/useStore';
import { ActivityDock } from '@/components/system/ActivityDock';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell() {
  const isSystemApp = APP_FLAVOR === 'system';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(() =>
    isSystemApp && typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false,
  );

  const auth = useStore((s) => s.auth);
  const mode = useStore((s) => s.mode);
  const refreshCart = useStore((s) => s.refreshCart);

  // Keep the topbar cart badge in sync on login / mode switch (customers only).
  useEffect(() => {
    if (auth?.roles.includes('customer')) void refreshCart();
  }, [auth?.sub, auth?.roles, mode, refreshCart]);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onToggleDock={() => setDockOpen((v) => !v)}
        />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-4 py-5 lg:px-6 lg:py-6">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Right activity dock — inline on lg, overlay on small screens */}
      {isSystemApp && dockOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setDockOpen(false)} />
      )}
      {isSystemApp && (
        <div
          className={cn(
            'z-40 w-96 max-w-full shrink-0',
            dockOpen ? 'fixed inset-y-0 right-0 lg:static' : 'hidden',
          )}
        >
          <ActivityDock onClose={() => setDockOpen(false)} />
        </div>
      )}
    </div>
  );
}
