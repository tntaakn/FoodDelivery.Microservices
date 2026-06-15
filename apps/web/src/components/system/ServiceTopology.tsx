import { SERVICE_NODES, type ServiceNode } from '@/lib/constants';
import { cn } from '@/lib/cn';
import type { ServiceStatus } from '@/services/eventLog';
import { useStore } from '@/store/useStore';
import { TONE_DOT } from '@/components/ui';

const LANES = [
  { lane: 0, title: 'Client' },
  { lane: 1, title: 'Edge' },
  { lane: 2, title: 'Microservices' },
  { lane: 3, title: 'Hạ tầng' },
];

const STATUS_RING: Record<ServiceStatus, string> = {
  up: 'border-emerald-300',
  down: 'border-rose-300',
  degraded: 'border-amber-300',
  busy: 'border-brand-300',
  unknown: 'border-slate-200',
};

const STATUS_LABEL: Record<ServiceStatus, string> = {
  up: 'hoạt động',
  down: 'mất kết nối',
  degraded: 'lỗi',
  busy: 'đang xử lý',
  unknown: 'chưa rõ',
};

const STATUS_DOT: Record<ServiceStatus, string> = {
  up: 'bg-emerald-500',
  down: 'bg-rose-500',
  degraded: 'bg-amber-500',
  busy: 'bg-brand-500',
  unknown: 'bg-slate-300',
};

function NodeCard({ node }: { node: ServiceNode }) {
  const status = useStore((s) => s.serviceStatus[node.id] ?? 'unknown');
  const pulse = useStore((s) => s.pulses[node.id] ?? 0);
  return (
    <div
      className={cn(
        'rounded-xl border-2 bg-white px-3 py-2 shadow-sm transition-colors',
        STATUS_RING[status],
      )}
    >
      {/* key=pulse remounts to replay the flash animation on each hop */}
      <div key={pulse} className={pulse ? 'animate-flash rounded-md' : ''}>
        <div className="flex items-center gap-2">
          <span className={cn('h-2 w-2 rounded-full', TONE_DOT[node.tone])} />
          <span className="truncate text-xs font-semibold text-slate-800">{node.label}</span>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="font-mono text-[10px] text-slate-400">{node.port ? `:${node.port}` : '—'}</span>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
            <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[status])} />
            {STATUS_LABEL[status]}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ServiceTopology() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
      {LANES.map((lane) => (
        <div key={lane.lane} className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {lane.title}
          </p>
          {SERVICE_NODES.filter((n) => n.lane === lane.lane).map((n) => (
            <NodeCard key={n.id} node={n} />
          ))}
        </div>
      ))}
    </div>
  );
}
