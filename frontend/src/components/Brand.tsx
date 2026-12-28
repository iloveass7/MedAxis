import { Cross } from 'lucide-react';

export function Brand({ detail = 'Dhaka' }: { detail?: string }) {
  return (
    <span className="flex items-center gap-3">
      <span className="bg-primary text-on-primary flex size-10 items-center justify-center rounded-full shadow-sm">
        <Cross className="size-5" aria-hidden="true" />
      </span>
      <span>
        <span className="font-display block text-lg leading-6 font-semibold">MedAxis</span>
        <span className="text-on-surface-variant block font-mono text-xs">{detail}</span>
      </span>
    </span>
  );
}
