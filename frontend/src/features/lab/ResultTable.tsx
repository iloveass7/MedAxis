import { Badge, Table } from '../../components/ui';
import type { ResultRow } from '../../lib/types';

export function normalRange({ min, max }: Pick<ResultRow, 'min' | 'max'>): string {
  if (min !== null && max !== null) return `${min} to ${max}`;
  if (min !== null) return `${min} or more`;
  if (max !== null) return `${max} or less`;
  return '-';
}

export function ResultTable({ rows }: { rows: ResultRow[] }) {
  return (
    <Table head={['Test', 'Result', 'Unit', 'Normal range', 'Note']}>
      {rows.map((row) => (
        <tr key={row.key}>
          <td>{row.label}</td>
          <td className="font-semibold tabular-nums">{row.value ?? '-'}</td>
          <td className="text-on-surface-variant">{row.unit}</td>
          <td className="text-on-surface-variant whitespace-nowrap">{normalRange(row)}</td>
          <td>
            {row.flag === 'HIGH' && <Badge tone="error">High</Badge>}
            {row.flag === 'LOW' && <Badge tone="warning">Low</Badge>}
            {row.flag === 'NORMAL' && <Badge tone="success">Normal</Badge>}
          </td>
        </tr>
      ))}
    </Table>
  );
}
