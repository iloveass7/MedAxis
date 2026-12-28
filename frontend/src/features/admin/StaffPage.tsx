import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ReasonModal } from '../../components/ReasonModal';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Empty,
  ErrorNote,
  Input,
  Modal,
  PageHeader,
  QueryView,
  Table,
  type Tone,
} from '../../components/ui';
import { apiFile, apiGet, apiPost, apiPut } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { sentenceCase } from '../../lib/format';
import { roleNames, type StaffMember, type StaffStatus } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const statusTones: Record<StaffStatus, Tone> = {
  PENDING: 'warning',
  ACTIVE: 'success',
  REJECTED: 'neutral',
  SUSPENDED: 'error',
};

type Decision = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REACTIVATE';

function describeStaff(person: StaffMember) {
  if (person.doctor) return `${person.doctor.bmdcNumber} · ${person.doctor.specialty}`;
  if (person.role === 'ADMIN') return 'All branches';
  return [person.branch?.name, person.department].filter(Boolean).join(' · ');
}

async function openCertificate(id: string) {
  // Opened before the download, because browsers block windows that open later.
  const tab = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await apiFile(`/staff/credentials/${id}`));
    if (tab) tab.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

function AssignDoctorsModal({
  person,
  doctors,
  onClose,
}: {
  person: StaffMember;
  doctors: StaffMember[];
  onClose: () => void;
}) {
  const save = useAction(
    (doctorIds: string[]) => apiPut(`/staff/${person.id}/assisted-doctors`, { doctorIds }),
    { success: 'Doctors assigned', onSuccess: onClose },
  );
  return (
    <Modal title={`Doctors for ${person.name}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(new FormData(event.currentTarget).getAll('doctor').map(String));
        }}
      >
        <p className="text-on-surface-variant mb-3">
          {person.name} can run the queue and sessions of the selected doctors.
        </p>
        <div className="flex flex-col">
          {doctors.map(({ id, name, doctor }) => (
            <label key={id} className="flex min-h-10 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="doctor"
                value={doctor!.id}
                defaultChecked={person.assistedDoctorIds.includes(doctor!.id)}
                className="accent-primary size-4"
              />
              {name}
              <span className="text-on-surface-variant text-xs">{doctor!.specialty}</span>
            </label>
          ))}
        </div>
        <div className="mt-5 flex justify-end">
          <Button type="submit" busy={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function InviteAdminModal({ onClose }: { onClose: () => void }) {
  const invite = useAction((details: object) => apiPost('/staff/admins', details), {
    success: 'We emailed a link to choose a password',
    onSuccess: onClose,
    quiet: true,
  });
  return (
    <Modal title="Add an admin" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          invite.mutate(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        {invite.error && <ErrorNote error={invite.error} />}
        <p className="text-on-surface-variant">
          An admin can see every branch, approve staff and issue refunds.
        </p>
        <Input label="Full name" name="name" minLength={2} required />
        <Input label="Email" name="email" type="email" required />
        <Button type="submit" busy={invite.isPending}>
          Send invitation
        </Button>
      </form>
    </Modal>
  );
}

export function StaffPage() {
  const user = useUser();
  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: ({ signal }) => apiGet<StaffMember[]>('/staff', signal),
  });
  const [asking, setAsking] = useState<{ person: StaffMember; decision: Decision } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [assigning, setAssigning] = useState<StaffMember | null>(null);

  const decide = useAction(
    (input: { person: StaffMember; decision: Decision; reason?: string }) =>
      apiPost(`/staff/${input.person.id}/decision`, {
        decision: input.decision,
        reason: input.reason,
      }),
    { success: 'Account updated', onSuccess: () => setAsking(null) },
  );
  const setHead = useAction(
    (person: StaffMember) =>
      apiPut(`/staff/${person.id}/department-head`, { isDeptHead: !person.isDeptHead }),
    { success: 'Department head updated' },
  );
  const view = useAction(openCertificate);

  return (
    <>
      <PageHeader title="Staff" eyebrow="Accounts and approvals">
        <Button onClick={() => setInviting(true)}>Add admin</Button>
      </PageHeader>
      <QueryView query={staff}>
        {(people) => {
          const pending = people.filter((person) => person.status === 'PENDING');
          const others = people.filter((person) => person.status !== 'PENDING');
          return (
            <div className="flex flex-col gap-5">
              <Card>
                <CardTitle aside={`${pending.length} waiting`}>Waiting for approval</CardTitle>
                {pending.length === 0 && <Empty title="Nobody is waiting" />}
                <ul className="grid gap-3 xl:grid-cols-2">
                  {pending.map((person) => (
                    <li
                      key={person.id}
                      className="bg-surface-low flex flex-wrap items-center justify-between gap-3 rounded-lg p-4"
                    >
                      <div>
                        <p className="font-semibold">{person.name}</p>
                        <p className="text-on-surface-variant text-xs">
                          {roleNames[person.role]} · {describeStaff(person)}
                        </p>
                        {person.credentials.length === 0 && (
                          <p className="text-warning mt-1 text-xs">No certificate uploaded</p>
                        )}
                        {person.credentials.map((credential) => (
                          <button
                            key={credential.id}
                            type="button"
                            onClick={() => view.mutate(credential.id)}
                            className="text-primary mt-1 block cursor-pointer text-xs font-semibold hover:underline"
                          >
                            View {credential.fileName}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="success"
                          disabled={decide.isPending}
                          onClick={() => decide.mutate({ person, decision: 'APPROVE' })}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setAsking({ person, decision: 'REJECT' })}
                        >
                          Reject
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card>
                <CardTitle aside={`${others.length} accounts`}>All staff</CardTitle>
                <Table head={['Name', 'Role', 'Details', 'Status', 'Actions']}>
                  {others.map((person) => (
                    <tr key={person.id}>
                      <td>
                        <p className="font-semibold">{person.name}</p>
                        <p className="text-on-surface-variant text-xs">{person.email}</p>
                      </td>
                      <td className="whitespace-nowrap">
                        {roleNames[person.role]}
                        {person.isDeptHead && (
                          <p className="text-on-surface-variant text-xs">Department head</p>
                        )}
                      </td>
                      <td>{describeStaff(person)}</td>
                      <td>
                        <Badge tone={statusTones[person.status]}>
                          {sentenceCase(person.status)}
                        </Badge>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          {person.status === 'ACTIVE' && person.role === 'RECEPTIONIST' && (
                            <Button size="sm" variant="quiet" onClick={() => setAssigning(person)}>
                              Doctors
                            </Button>
                          )}
                          {person.status === 'ACTIVE' && person.department && (
                            <Button
                              size="sm"
                              variant="quiet"
                              disabled={setHead.isPending}
                              onClick={() => setHead.mutate(person)}
                            >
                              {person.isDeptHead ? 'Remove as head' : 'Make head'}
                            </Button>
                          )}
                          {person.status === 'ACTIVE' && person.email !== user.email && (
                            <Button
                              size="sm"
                              variant="quiet"
                              onClick={() => setAsking({ person, decision: 'SUSPEND' })}
                            >
                              Suspend
                            </Button>
                          )}
                          {person.status === 'SUSPENDED' && (
                            <Button
                              size="sm"
                              variant="quiet"
                              onClick={() => decide.mutate({ person, decision: 'REACTIVATE' })}
                            >
                              Reactivate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
              </Card>

              {assigning && (
                <AssignDoctorsModal
                  person={assigning}
                  doctors={people.filter((person) => person.doctor && person.status === 'ACTIVE')}
                  onClose={() => setAssigning(null)}
                />
              )}
            </div>
          );
        }}
      </QueryView>

      {inviting && <InviteAdminModal onClose={() => setInviting(false)} />}
      {asking && (
        <ReasonModal
          title={`${sentenceCase(asking.decision)} ${asking.person.name}?`}
          message={
            asking.decision === 'SUSPEND'
              ? 'They are signed out at once and cannot sign in again until reactivated.'
              : undefined
          }
          confirm={sentenceCase(asking.decision)}
          busy={decide.isPending}
          onConfirm={(reason) => decide.mutate({ ...asking, reason })}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}
