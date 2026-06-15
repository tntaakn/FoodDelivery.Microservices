import { Activity, ExternalLink, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStore } from '@/store/useStore';
import { Badge, Button } from '@/components/ui';
import { ActivityFeed } from './ActivityFeed';

export function ActivityDock({ onClose }: { onClose: () => void }) {
  const activity = useStore((s) => s.activity);
  const clear = useStore((s) => s.clearActivity);
  const mode = useStore((s) => s.mode);

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-brand-500" />
          <span className="text-sm font-semibold text-slate-800">Luồng hệ thống</span>
          <Badge tone={mode === 'live' ? 'violet' : 'slate'}>
            {mode === 'live' ? 'Live' : 'Demo'}
          </Badge>
        </div>
        <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
        <span className="text-[11px] text-slate-400">{activity.length} sự kiện</span>
        <div className="flex items-center gap-1">
          <Link
            to="/system"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100"
          >
            <ExternalLink className="h-3 w-3" /> Toàn cảnh
          </Link>
          <Button variant="ghost" size="sm" onClick={clear}>
            <Trash2 className="h-3.5 w-3.5" /> Xóa
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <ActivityFeed entries={activity} />
      </div>
    </aside>
  );
}
