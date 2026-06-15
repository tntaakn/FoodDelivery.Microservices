import type { ReactNode } from 'react';
import type { Tone } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { TONE_SOFT, TONE_TEXT } from './tones';

export function Stat({
  label,
  value,
  icon,
  tone = 'slate',
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  hint?: ReactNode;
}) {
  return (
    <div className={cn('rounded-2xl border p-4', TONE_SOFT[tone])}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon && <span className={TONE_TEXT[tone]}>{icon}</span>}
      </div>
      <div className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}
