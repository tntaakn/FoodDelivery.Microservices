import { Check, X } from 'lucide-react';
import { STATUS_FLOW, STATUS_META } from '@/lib/constants';
import { OrderStatus } from '@/lib/types';
import { cn } from '@/lib/cn';

/** Horizontal progress through PENDING → COOKING/preparing → DELIVERING → COMPLETED. */
export function StatusStepper({ status }: { status: OrderStatus }) {
  if (status === OrderStatus.CANCELLED) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        <X className="h-4 w-4" />
        Đơn đã bị hủy.
      </div>
    );
  }

  const currentStep = STATUS_META[status].step;

  return (
    <div className="flex items-center">
      {STATUS_FLOW.map((s, i) => {
        const meta = STATUS_META[s];
        const done = i < currentStep;
        const active = i === currentStep;
        return (
          <div key={s} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-semibold transition-colors',
                  done && 'border-emerald-500 bg-emerald-500 text-white',
                  active && 'border-brand-500 bg-brand-500 text-white animate-pulse-ring',
                  !done && !active && 'border-slate-200 bg-white text-slate-300',
                )}
              >
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <span
                className={cn(
                  'whitespace-nowrap text-[11px] font-medium',
                  active ? 'text-slate-800' : 'text-slate-400',
                )}
              >
                {meta.label}
              </span>
            </div>
            {i < STATUS_FLOW.length - 1 && (
              <div
                className={cn(
                  'mx-1 mb-5 h-0.5 flex-1 rounded-full',
                  i < currentStep ? 'bg-emerald-500' : 'bg-slate-200',
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
