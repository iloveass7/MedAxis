import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorNote,
  Input,
  Modal,
  PageHeader,
  QueryView,
  Table,
} from '../../components/ui';
import { apiGet, apiPost, apiPut } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import type { CatalogueField, CatalogueTest } from '../../lib/types';
import { useAction } from '../../lib/useAction';

interface Row {
  id: number;
  /** Kept for a result that already exists. New ones get a key from their name. */
  key: string | null;
  label: string;
  unit: string;
  min: string;
  max: string;
}

let nextRow = 0;
const emptyRow = (): Row => ({
  id: nextRow++,
  key: null,
  label: '',
  unit: '',
  min: '',
  max: '',
});
const toRow = ({ key, label, unit, min, max }: CatalogueField): Row => ({
  id: nextRow++,
  key,
  label,
  unit,
  min: min === null ? '' : String(min),
  max: max === null ? '' : String(max),
});

const toField = (row: Row, index: number): CatalogueField => {
  const slug = row.label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '');
  return {
    key: row.key ?? (slug.slice(0, 40) || `result_${index + 1}`),
    label: row.label,
    unit: row.unit,
    min: row.min === '' ? null : Number(row.min),
    max: row.max === '' ? null : Number(row.max),
  };
};

function TestModal({ test, onClose }: { test: CatalogueTest | null; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => test?.fields.map(toRow) ?? [emptyRow()]);
  const save = useAction(
    (details: object) =>
      test ? apiPut(`/lab/catalogue/${test.id}`, details) : apiPost('/lab/catalogue', details),
    { success: 'Lab test saved', onSuccess: onClose, quiet: true },
  );
  const change = (id: number, field: 'label' | 'unit' | 'min' | 'max', value: string) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)));

  return (
    <Modal title={test ? 'Change lab test' : 'Add a lab test'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          save.mutate({
            name: form.get('name'),
            pricePaisa: Math.round(Number(form.get('price')) * 100),
            isActive: form.get('isActive') === 'on',
            fields: rows.map(toField),
          });
        }}
      >
        {save.error && <ErrorNote error={save.error} />}
        <Input label="Name" name="name" defaultValue={test?.name} minLength={2} required />
        <Input
          label="Price (৳)"
          name="price"
          type="number"
          min={0}
          step={0.01}
          defaultValue={test ? test.pricePaisa / 100 : undefined}
          required
        />
        <label className="flex min-h-10 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={test?.isActive ?? true}
            className="accent-primary size-4"
          />
          Can be ordered
        </label>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-semibold">Results to enter</legend>
          {rows.map((row, index) => (
            <div key={row.id} className="bg-surface-low rounded-lg p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label={`Result ${index + 1}`}
                    value={row.label}
                    onChange={(event) => change(row.id, 'label', event.target.value)}
                    maxLength={60}
                    required
                  />
                </div>
                <Button
                  variant="quiet"
                  aria-label={`Remove result ${index + 1}`}
                  disabled={rows.length === 1}
                  onClick={() => setRows(rows.filter(({ id }) => id !== row.id))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Input
                  label="Unit"
                  value={row.unit}
                  onChange={(event) => change(row.id, 'unit', event.target.value)}
                  maxLength={20}
                />
                <Input
                  label="Lowest normal"
                  type="number"
                  step="any"
                  value={row.min}
                  onChange={(event) => change(row.id, 'min', event.target.value)}
                />
                <Input
                  label="Highest normal"
                  type="number"
                  step="any"
                  value={row.max}
                  onChange={(event) => change(row.id, 'max', event.target.value)}
                />
              </div>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() => setRows([...rows, emptyRow()])}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add a result
          </Button>
        </fieldset>
        <p className="text-on-surface-variant text-xs">
          Earlier reports and bills keep the ranges and prices they were made with.
        </p>
        <Button type="submit" busy={save.isPending}>
          Save lab test
        </Button>
      </form>
    </Modal>
  );
}

export function LabTestsPage() {
  const [editing, setEditing] = useState<CatalogueTest | 'new' | null>(null);
  const tests = useQuery({
    queryKey: ['catalogue'],
    queryFn: ({ signal }) => apiGet<CatalogueTest[]>('/lab/catalogue', signal),
  });
  return (
    <>
      <PageHeader title="Lab tests" eyebrow="Prices, units and normal ranges">
        <Button onClick={() => setEditing('new')}>Add lab test</Button>
      </PageHeader>
      <Card>
        <QueryView query={tests}>
          {(list) =>
            list.length === 0 ? (
              <Empty title="No lab tests yet">Add one so reception can order it.</Empty>
            ) : (
              <Table head={['Test', 'Results', 'Price', 'Status', 'Actions']}>
                {list.map((test) => (
                  <tr key={test.id}>
                    <td className="font-semibold">{test.name}</td>
                    <td className="text-on-surface-variant">
                      {test.fields.map(({ label }) => label).join(', ')}
                    </td>
                    <td className="tabular-nums">{formatMoney(test.pricePaisa)}</td>
                    <td>
                      <Badge tone={test.isActive ? 'success' : 'neutral'}>
                        {test.isActive ? 'Can be ordered' : 'Switched off'}
                      </Badge>
                    </td>
                    <td>
                      <Button size="sm" variant="secondary" onClick={() => setEditing(test)}>
                        Change
                      </Button>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </QueryView>
      </Card>
      {editing && (
        <TestModal test={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
