import {
  Activity,
  Boxes,
  CircuitBoard,
  Database,
  Globe2,
  Network,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { SERVICE_NODES } from '@/lib/constants';
import type { ActivityEntry, ActivityKind } from '@/services/eventLog';
import { useStore } from '@/store/useStore';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Stat,
  TONE_PILL,
} from '@/components/ui';
import { ActivityFeed } from '@/components/system/ActivityFeed';
import { KIND_META } from '@/components/system/activity-meta';
import { RequestInspector } from '@/components/system/RequestInspector';
import { ServiceTopology } from '@/components/system/ServiceTopology';

const KINDS = Object.keys(KIND_META) as ActivityKind[];
const FRONTEND_NODES = SERVICE_NODES.filter((node) => node.lane === 0);
const BACKEND_SERVICE_NODES = SERVICE_NODES.filter((node) => node.kind === 'service');
const DATABASE_NODES = SERVICE_NODES.filter((node) => node.kind === 'db');
const INFRA_NODES = SERVICE_NODES.filter(
  (node) => node.kind === 'identity' || node.kind === 'broker' || node.kind === 'cache',
);

function pct(ok: number, total: number): string {
  if (total === 0) return '100%';
  return `${Math.round((ok / total) * 100)}%`;
}

function MetricRow({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 last:border-0">
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-slate-700">{label}</div>
        {hint && <div className="truncate text-xs text-slate-400">{hint}</div>}
      </div>
      <div className="font-semibold text-slate-900">{value}</div>
    </div>
  );
}

export function SystemPage() {
  const activity = useStore((s) => s.activity);
  const clear = useStore((s) => s.clearActivity);
  const [selected, setSelected] = useState<ActivityEntry | null>(null);

  const httpCount = activity.filter((e) => e.kind === 'http').length;
  const eventCount = activity.filter((e) => e.kind === 'event' || e.kind === 'consume').length;
  const errorCount = activity.filter((e) => !e.ok).length;
  const statusMap = useStore((s) => s.serviceStatus);

  const metrics = useMemo(() => {
    const http = activity.filter((e) => e.kind === 'http');
    const successfulHttp = http.filter((e) => e.ok).length;
    const durations = http.map((e) => e.durationMs).filter((n): n is number => typeof n === 'number');
    const avgLatency = durations.length
      ? Math.round(durations.reduce((sum, n) => sum + n, 0) / durations.length)
      : 0;
    const dbOps = activity.filter((e) => e.kind === 'db');
    const cacheOps = activity.filter((e) => e.kind === 'cache');
    const brokerOps = activity.filter((e) => e.kind === 'event' || e.kind === 'consume');
    const knownServices = SERVICE_NODES.filter((node) => statusMap[node.id] && statusMap[node.id] !== 'unknown');
    const healthyServices = knownServices.filter((node) => statusMap[node.id] === 'up').length;

    return {
      successfulHttp,
      avgLatency,
      dbOps,
      cacheOps,
      brokerOps,
      knownServices,
      healthyServices,
    };
  }, [activity, statusMap]);

  return (
    <div>
      <PageHeader
        icon={<Network className="h-5 w-5" />}
        title="System Dashboard"
        subtitle="Theo dõi trạng thái ứng dụng, API, hạ tầng và cơ sở dữ liệu."
        actions={
          <>
            <Badge tone="violet">Gateway thật</Badge>
            <Button variant="outline" size="sm" onClick={clear}>
              <Trash2 className="h-3.5 w-3.5" /> Xóa nhật ký
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Tổng sự kiện" value={activity.length} tone="slate" icon={<Activity className="h-4 w-4" />} />
        <Stat label="HTTP" value={httpCount} tone="sky" />
        <Stat label="Event/Consume" value={eventCount} tone="orange" />
        <Stat label="Lỗi" value={errorCount} tone={errorCount ? 'rose' : 'emerald'} />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Ứng dụng & API" subtitle="Frontend ports và gateway traffic" />
          <CardBody>
            <MetricRow label="Frontend apps" value={FRONTEND_NODES.length} hint="3000 system · 3001 customer · 3002 restaurant · 3003 shipper" />
            <MetricRow label="Backend services" value={BACKEND_SERVICE_NODES.length} hint="5001 restaurant · 5002 cart · 5003 order · 5004 payment · 5005 chat · 5006 user-profile" />
            <MetricRow label="API success rate" value={pct(metrics.successfulHttp, httpCount)} hint={`${metrics.successfulHttp}/${httpCount} HTTP ok`} />
            <MetricRow label="Độ trễ API trung bình" value={metrics.avgLatency ? `${metrics.avgLatency}ms` : '-'} hint="Tính từ request gateway trong phiên hiện tại" />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Hạ tầng" subtitle="Keycloak, RabbitMQ, Redis và service runtime" />
          <CardBody>
            <MetricRow label="Service đã quan sát" value={metrics.knownServices.length} hint={`${metrics.healthyServices} service đang healthy`} />
            <MetricRow label="Infra nodes" value={INFRA_NODES.length} hint="Keycloak · RabbitMQ · Redis" />
            <MetricRow label="Broker events" value={metrics.brokerOps.length} hint="Publish + consume qua RabbitMQ" />
            <MetricRow label="Redis operations" value={metrics.cacheOps.length} hint="Cart cache reads/writes" />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Cơ sở dữ liệu" subtitle="Restaurant, Order, Chat và User Profile DB" />
          <CardBody>
            <MetricRow label="DB operations" value={metrics.dbOps.length} hint="SELECT/INSERT/UPDATE được log trong phiên" />
            {DATABASE_NODES.map((node) => (
              <MetricRow
                key={node.id}
                label={node.label}
                value={metrics.dbOps.filter((e) => e.target === node.id).length}
                hint={`PostgreSQL :${node.port}`}
              />
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="App ports" value="3000-3003" tone="violet" icon={<Globe2 className="h-4 w-4" />} />
        <Stat label="API ports" value="5000-5006" tone="sky" icon={<CircuitBoard className="h-4 w-4" />} />
        <Stat label="Infra" value="Keycloak/RMQ/Redis" tone="orange" icon={<Boxes className="h-4 w-4" />} />
        <Stat label="Databases" value={`${DATABASE_NODES.length} PostgreSQL`} tone="emerald" icon={<Database className="h-4 w-4" />} />
      </div>

      <Card className="mb-4">
        <CardHeader title="Sơ đồ dịch vụ" subtitle="Frontend, gateway, microservices và hạ tầng" />
        <CardBody>
          <ServiceTopology />
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {KINDS.map((k) => {
              const m = KIND_META[k];
              const Icon = m.icon;
              return (
                <span
                  key={k}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                    TONE_PILL[m.tone],
                  )}
                >
                  <Icon className="h-3 w-3" />
                  {m.label}
                </span>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Nhật ký hoạt động" subtitle="Mới nhất ở trên cùng · bấm để xem chi tiết" />
          <div className="max-h-[28rem] overflow-y-auto">
            <ActivityFeed entries={activity} selectedId={selected?.id} onSelect={setSelected} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Chi tiết request / event" />
          <CardBody>
            <RequestInspector entry={selected} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
