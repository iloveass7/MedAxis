import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { LabBadge } from '../../components/status';
import {
  Button,
  buttonClass,
  Card,
  Empty,
  Input,
  Modal,
  PageHeader,
  QueryView,
} from '../../components/ui';
import { apiGet, apiPost } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { formatDateTime, formatMoney } from '../../lib/format';
import { LIVE_BACKUP_MS } from '../../lib/live';
import type { BasicPatient, LabOrder, LabTest } from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { PatientPicker } from '../queue/AddPatientModal';

function TestPicker({ patient, onDone }: { patient: BasicPatient; onDone: () => void }) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [chosen, setChosen] = useState<string[]>([]);
  const tests = useQuery({
    queryKey: ['lab-tests'],
    queryFn: ({ signal }) => apiGet<LabTest[]>('/lab/tests', signal),
  });
  const order = useAction(
    () => apiPost('/lab/orders', { patientId: patient.id, testIds: chosen }, idempotencyKey),
    { success: 'Tests ordered', onSuccess: onDone },
  );
  return (
    <QueryView query={tests}>
      {(list) => {
        const total = list
          .filter(({ id }) => chosen.includes(id))
          .reduce((sum, { pricePaisa }) => sum + pricePaisa, 0);
        return (
          <>
            <p className="mb-3">
              Tests for <strong>{patient.name}</strong>{' '}
              <span className="text-on-surface-variant font-mono text-xs">
                {patient.patientCode}
              </span>
            </p>
            <ul>
              {list.map((test) => (
                <li key={test.id}>
                  <label className="flex min-h-10 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="accent-primary size-4"
                      checked={chosen.includes(test.id)}
                      onChange={(event) =>
                        setChosen(
                          event.target.checked
                            ? [...chosen, test.id]
                            : chosen.filter((id) => id !== test.id),
                        )
                      }
                    />
                    <span className="flex-1">{test.name}</span>
                    <span className="tabular-nums">{formatMoney(test.pricePaisa)}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="border-outline-variant/50 mt-4 flex items-center justify-between border-t pt-4">
              <p className="font-semibold">Total {formatMoney(total)}</p>
              <Button
                disabled={chosen.length === 0}
                busy={order.isPending}
                onClick={() => order.mutate()}
              >
                Order tests
              </Button>
            </div>
          </>
        );
      }}
    </QueryView>
  );
}

function NewOrderModal({ onClose }: { onClose: () => void }) {
  const [patient, setPatient] = useState<BasicPatient | null>(null);
  return (
    <Modal title="New lab order" onClose={onClose}>
      {patient ? (
        <TestPicker patient={patient} onDone={onClose} />
      ) : (
        <PatientPicker action="Choose" onPick={setPatient} />
      )}
    </Modal>
  );
}

export function LabOrdersPage() {
  const user = useUser();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const term = useDeferredValue(search.trim());
  const orders = useQuery({
    queryKey: ['lab-orders', term],
    queryFn: ({ signal }) =>
      apiGet<LabOrder[]>(`/lab/orders?${new URLSearchParams({ search: term })}`, signal),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_BACKUP_MS,
  });
  const handOver = useAction(
    ({ id, version }: LabOrder['items'][number]) =>
      apiPost(`/lab/items/${id}/hand-over`, { version }),
    { success: 'Recorded as handed over' },
  );
  return (
    <>
      <PageHeader title="Lab orders" eyebrow={user.branch?.name}>
        <Button onClick={() => setAdding(true)}>New order</Button>
      </PageHeader>
      <div className="mb-5 max-w-md">
        <Input
          label="Find an order"
          type="search"
          placeholder="Patient name, code or phone"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <QueryView query={orders}>
        {(list) =>
          list.length === 0 ? (
            <Card>
              <Empty title={term ? 'No matching orders' : 'No lab orders yet'} />
            </Card>
          ) : (
            <ul className="flex flex-col gap-4">
              {list.map((order) => (
                <li key={order.id}>
                  <Card>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-semibold">
                        {order.patient.name}{' '}
                        <span className="text-on-surface-variant font-mono text-xs">
                          {order.patient.patientCode} · {order.patient.phone}
                        </span>
                      </h2>
                      <p className="text-on-surface-variant font-mono text-xs">
                        {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <ul className="divide-outline-variant/40 mt-3 divide-y">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <span>{item.test.name}</span>
                          <span className="flex flex-wrap items-center gap-2">
                            <LabBadge stage={item.stage} />
                            {(item.stage === 'APPROVED' || item.stage === 'DELIVERED') && (
                              <Link
                                to={`/reports/${item.id}`}
                                className={buttonClass('secondary', 'sm')}
                              >
                                Print
                              </Link>
                            )}
                            {item.stage === 'APPROVED' && (
                              <Button
                                size="sm"
                                disabled={handOver.isPending}
                                onClick={() => handOver.mutate(item)}
                              >
                                Handed over
                              </Button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {adding && <NewOrderModal onClose={() => setAdding(false)} />}
    </>
  );
}
