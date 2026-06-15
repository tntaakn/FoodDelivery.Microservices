import { Hammer } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui';

/** Temporary placeholder; replaced by the real feature screens. */
export function Stub({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <EmptyState icon={<Hammer className="h-7 w-7" />} title="Đang hoàn thiện màn hình này…" />
    </div>
  );
}
