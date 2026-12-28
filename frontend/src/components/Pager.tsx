import type { Page } from '../lib/types';
import { Button } from './ui';

export function Pager({
  data: { page, pageSize, total },
  onChange,
}: {
  data: Page<unknown>;
  onChange: (page: number) => void;
}) {
  return (
    <div className="mt-4 flex items-center justify-between">
      <p className="text-on-surface-variant text-xs">
        {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Newer
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={page * pageSize >= total}
          onClick={() => onChange(page + 1)}
        >
          Older
        </Button>
      </div>
    </div>
  );
}
