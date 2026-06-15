import { Activity, Network, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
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

export function SystemPage() {
  const activity = useStore((s) => s.activity);
  const clear = useStore((s) => s.clearActivity);
  const mode = useStore((s) => s.mode);
  const [selected, setSelected] = useState<ActivityEntry | null>(null);

  const httpCount = activity.filter((e) => e.kind === 'http').length;
  const eventCount = activity.filter((e) => e.kind === 'event' || e.kind === 'consume').length;
  const errorCount = activity.filter((e) => !e.ok).length;

  return (
    <div>
      <PageHeader
        icon={<Network className="h-5 w-5" />}
        title="Trực quan hóa hệ thống"
        subtitle="Highlight phản hồi giữa các microservice — mỗi HTTP hop và event AMQP đều hiện ở đây."
        actions={
          <>
            <Badge tone={mode === 'live' ? 'violet' : 'slate'}>
              {mode === 'live' ? 'Live · api-gateway thật' : 'Demo · mô phỏng'}
            </Badge>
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

      <Card className="mb-4">
        <CardHeader title="Sơ đồ dịch vụ" subtitle="Trạng thái + nhấp nháy khi service phản hồi" />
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
