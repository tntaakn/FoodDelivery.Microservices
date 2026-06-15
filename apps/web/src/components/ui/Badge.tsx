import type { ReactNode } from 'react';
import type { Tone } from '@/lib/constants';
import { STATUS_META } from '@/lib/constants';
import type { OrderStatus } from '@/lib/types';
import { cn } from '@/lib/cn';
import { TONE_DOT, TONE_PILL } from './tones';

export function Badge({
  tone = 'slate',
  children,
  dot = false,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONE_PILL[tone],
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', TONE_DOT[tone])} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot className={className}>
      {meta.label}
    </Badge>
  );
}
