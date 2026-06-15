import { MousePointerClick } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import type { ActivityEntry } from '@/services/eventLog';
import { Badge } from '@/components/ui';
import { KIND_META } from './activity-meta';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="text-right font-medium text-slate-700">{value}</span>
    </div>
  );
}

export function RequestInspector({ entry }: { entry: ActivityEntry | null }) {
  if (!entry) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-slate-400">
        <MousePointerClick className="h-6 w-6" />
        <p className="text-xs">Chọn một dòng trong nhật ký để xem chi tiết payload.</p>
      </div>
    );
  }

  const meta = KIND_META[entry.kind];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Badge tone={entry.ok ? meta.tone : 'rose'}>{meta.label}</Badge>
        {entry.method && (
          <span className="font-mono text-xs font-semibold text-slate-600">{entry.method}</span>
        )}
        {entry.status != null && (
          <Badge tone={entry.ok ? 'emerald' : 'rose'}>{entry.status}</Badge>
        )}
        <Badge tone={entry.mode === 'live' ? 'violet' : 'slate'}>
          {entry.mode === 'live' ? 'Live' : 'Demo'}
        </Badge>
      </div>

      <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-1.5">
        <Row label="Tuyến" value={`${entry.source} → ${entry.target}`} />
        {entry.path && (
          <Row label="Path" value={<span className="font-mono">{entry.path}</span>} />
        )}
        <Row label="Nhãn" value={entry.label} />
        {entry.detail && <Row label="Chi tiết" value={entry.detail} />}
        {entry.durationMs != null && <Row label="Thời gian" value={`${entry.durationMs} ms`} />}
        <Row label="Lúc" value={formatDateTime(entry.at)} />
      </div>

      {entry.payload != null && (
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Payload
          </p>
          <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
            {JSON.stringify(entry.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
