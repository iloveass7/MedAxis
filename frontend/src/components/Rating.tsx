import { Star } from 'lucide-react';

export function Rating({ average, count }: { average: number; count: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
      <Star className="size-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
      <span className="font-semibold tabular-nums">{average.toFixed(1)}</span>
      <span className="text-on-surface-variant">
        ({count} {count === 1 ? 'review' : 'reviews'})
      </span>
    </span>
  );
}
