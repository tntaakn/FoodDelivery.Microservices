import { Star } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Read-only or interactive 5-star rating. */
export function Rating({
  value,
  onChange,
  size = 16,
  className,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: number;
  className?: string;
}) {
  const interactive = !!onChange;
  return (
    <div className={cn('inline-flex items-center gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!interactive}
          onClick={() => onChange?.(n)}
          className={cn(interactive ? 'cursor-pointer' : 'cursor-default')}
          aria-label={`${n} sao`}
        >
          <Star
            style={{ width: size, height: size }}
            className={cn(
              n <= value ? 'fill-amber-400 text-amber-400' : 'fill-transparent text-slate-300',
            )}
          />
        </button>
      ))}
    </div>
  );
}
