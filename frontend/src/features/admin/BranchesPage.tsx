import { useQuery } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Input, Modal, PageHeader, QueryView } from '../../components/ui';
import { apiGet, apiPost, apiPut } from '../../lib/api';
import type { Branch } from '../../lib/types';
import { useAction } from '../../lib/useAction';

function BranchModal({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const save = useAction(
    (details: object) =>
      branch ? apiPut(`/branches/${branch.id}`, details) : apiPost('/branches', details),
    { success: 'Branch saved', onSuccess: onClose },
  );
  return (
    <Modal title={branch ? 'Edit branch' : 'Add a branch'} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          save.mutate({
            name: form.get('name'),
            address: form.get('address') || null,
            latitude: Number(form.get('latitude')),
            longitude: Number(form.get('longitude')),
          });
        }}
      >
        <Input label="Name" name="name" defaultValue={branch?.name} minLength={2} required />
        <Input label="Address" name="address" defaultValue={branch?.address ?? ''} />
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Latitude"
            name="latitude"
            type="number"
            step="any"
            min={-90}
            max={90}
            defaultValue={branch?.latitude}
            required
          />
          <Input
            label="Longitude"
            name="longitude"
            type="number"
            step="any"
            min={-180}
            max={180}
            defaultValue={branch?.longitude}
            required
          />
        </div>
        <p className="text-on-surface-variant text-xs">
          The position is used to suggest the nearest branch when a doctor is not available.
        </p>
        <Button type="submit" busy={save.isPending}>
          Save branch
        </Button>
      </form>
    </Modal>
  );
}

export function BranchesPage() {
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });
  const [editing, setEditing] = useState<Branch | 'new' | null>(null);
  return (
    <>
      <PageHeader title="Branches">
        <Button onClick={() => setEditing('new')}>Add branch</Button>
      </PageHeader>
      <QueryView query={branches}>
        {(list) => (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((branch) => (
              <li key={branch.id}>
                <Card className="flex h-full flex-col justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold">{branch.name}</h2>
                    <p className="text-on-surface-variant mt-1 flex items-center gap-1.5">
                      <MapPin className="size-4 shrink-0" aria-hidden="true" />
                      {branch.address ?? 'No address yet'}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start"
                    onClick={() => setEditing(branch)}
                  >
                    Edit
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
      {editing && (
        <BranchModal branch={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
