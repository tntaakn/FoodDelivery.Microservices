import { ArrowRight } from 'lucide-react';
import { SERVICE_NODES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';
import type { ActivityEntry } from '@/services/eventLog';
import { TONE_PILL } from '@/components/ui';
import { KIND_META } from './activity-meta';

const NODE_LABEL: Record<string, string> = Object.fromEntries(
  SERVICE_NODES.map((n) => [n.id, n.label.replace('-service', '').replace(' (trình duyệt)', '')]),
);

function nodeLabel(id: string): string {
  return NODE_LABEL[id] ?? id;
}

export function ActivityFeed({
  entries,
  selectedId,
  onSelect,
  emptyHint = 'Chưa có hoạt động. Hãy thao tác trên giao diện để thấy luồng giữa các service.',
}: {
  entries: ActivityEntry[];
  selectedId?: string;
  onSelect?: (e: ActivityEntry) => void;
  emptyHint?: string;
}) {
  if (entries.length === 0) {
    return <p className="px-4 py-8 text-center text-xs text-slate-400">{emptyHint}</p>;
  }
  return (
    <ol className="flex flex-col">
      {entries.map((e) => {
        const meta = KIND_META[e.kind];
        const Icon = meta.icon;
        const tone = e.ok ? meta.tone : 'rose';
        return (
          <li key={e.id}>
            <button
              onClick={() => onSelect?.(e)}
              className={cn(
                'flex w-full items-start gap-2.5 border-b border-slate-100 px-3 py-2 text-left transition-colors',
                onSelect && 'hover:bg-slate-50',
                selectedId === e.id && 'bg-brand-50/60',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border',
                  TONE_PILL[tone],
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="font-medium text-slate-600">{nodeLabel(e.source)}</span>
                  <ArrowRight className="h-3 w-3" />
                  <span className="font-medium text-slate-600">{nodeLabel(e.target)}</span>
                  {e.status != null && (
                    <span
                      className={cn(
                        'ml-auto rounded px-1 font-mono text-[10px] font-semibold',
                        e.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700',
                      )}
                    >
                      {e.status}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs font-medium text-slate-800">{e.label}</p>
                {e.detail && <p className="truncate text-[11px] text-slate-400">{e.detail}</p>}
              </div>
              <div className="ml-1 shrink-0 text-right">
                <div className="font-mono text-[10px] text-slate-400">{formatTime(e.at)}</div>
                {e.durationMs != null && (
                  <div className="text-[10px] text-slate-400">{e.durationMs}ms</div>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
