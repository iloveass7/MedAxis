import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { SessionBadge } from '../../components/status';
import {
  Button,
  buttonClass,
  Card,
  Empty,
  ErrorNote,
  Input,
  Modal,
  PageHeader,
  QueryView,
  Select,
  Table,
  TextArea,
} from '../../components/ui';
import { ApiError, apiGet, apiPost, apiPut } from '../../lib/api';
import { useUser } from '../../lib/auth';
import { dhakaDay, formatDate, formatTime } from '../../lib/format';
import type { Branch, DoctorResult, StaffSession } from '../../lib/types';
import { useAction } from '../../lib/useAction';
import { SessionActions } from './SessionActions';

/** Reads a date and time as Dhaka time, whatever the computer's own time zone. */
const fromDhaka = (date: unknown, time: unknown) => new Date(`${date}T${time}:00+06:00`);

function useMyDoctors(): DoctorResult[] {
  const user = useUser();
  const doctors = useQuery({
    queryKey: ['doctors', 'all'],
    queryFn: ({ signal }) => apiGet<DoctorResult[]>('/doctors', signal),
  });
  return (doctors.data ?? []).filter(
    ({ id }) => id === user.doctorId || user.assistedDoctorIds.includes(id),
  );
}

function PublishModal({ onClose }: { onClose: () => void }) {
  const user = useUser();
  const doctors = useMyDoctors();
  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => apiGet<Branch[]>('/branches', signal),
  });
  const publish = useAction((details: object) => apiPost('/sessions', details), {
    success: 'Session published',
    onSuccess: onClose,
    quiet: true,
  });
  const errorOf = (field: string) =>
    publish.error instanceof ApiError
      ? publish.error.details.find((detail) => detail.field === field)?.message
      : undefined;

  return (
    <Modal title="Publish a session" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget));
          const startsAt = fromDhaka(form.date, form.from);
          const endsAt = fromDhaka(form.date, form.to);
          const slotMinutes = Number(form.slotMinutes);
          publish.mutate({
            doctorId: user.doctorId ?? form.doctorId,
            branchId: user.branch?.id ?? form.branchId,
            room: form.room || null,
            startsAt,
            endsAt,
            slotMinutes,
            capacity: Number(form.capacity),
          });
        }}
      >
        {publish.error && <ErrorNote error={publish.error} />}
        {!user.doctorId && (
          <Select label="Doctor" name="doctorId" required>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </Select>
        )}
        {!user.branch && (
          <Select label="Branch" name="branchId" required>
            {branches.data?.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
        )}
        <Input
          label="Date"
          name="date"
          type="date"
          min={dhakaDay()}
          required
          error={errorOf('startsAt')}
        />
        <div className="grid grid-cols-2 gap-4">
          <Input label="From" name="from" type="time" defaultValue="16:00" required />
          <Input
            label="To"
            name="to"
            type="time"
            defaultValue="20:00"
            required
            error={errorOf('endsAt')}
          />
          <Input
            label="Minutes for each patient"
            name="slotMinutes"
            type="number"
            min={5}
            max={120}
            defaultValue={15}
            required
          />
          <Input
            label="Number of patients"
            name="capacity"
            type="number"
            min={1}
            max={100}
            defaultValue={16}
            required
            error={errorOf('capacity')}
          />
        </div>
        <Input label="Room" name="room" maxLength={50} />
        <Button type="submit" busy={publish.isPending}>
          Publish session
        </Button>
      </form>
    </Modal>
  );
}

function DoctorProfileModal({
  doctors,
  onClose,
}: {
  doctors: DoctorResult[];
  onClose: () => void;
}) {
  const [doctor, setDoctor] = useState(doctors[0]!);
  const save = useAction((details: object) => apiPut(`/doctors/${doctor.id}`, details), {
    success: 'Doctor profile saved',
    onSuccess: onClose,
  });
  return (
    <Modal title="Doctor profile" onClose={onClose}>
      <form
        key={doctor.id}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget));
          save.mutate({
            specialty: form.specialty,
            about: form.about || null,
            feePaisa: Math.round(Number(form.fee) * 100),
          });
        }}
      >
        {doctors.length > 1 && (
          <Select
            label="Doctor"
            value={doctor.id}
            onChange={(event) => setDoctor(doctors.find(({ id }) => id === event.target.value)!)}
          >
            {doctors.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}
        <Input label="Specialty" name="specialty" defaultValue={doctor.specialty} required />
        <Input
          label="Consultation fee (৳)"
          name="fee"
          type="number"
          min={0}
          step={1}
          defaultValue={doctor.feePaisa / 100}
          required
        />
        <TextArea label="About" name="about" maxLength={1000} defaultValue={doctor.about ?? ''} />
        <Button type="submit" busy={save.isPending}>
          Save profile
        </Button>
      </form>
    </Modal>
  );
}

export function SessionsPage() {
  const user = useUser();
  const doctors = useMyDoctors();
  const [open, setOpen] = useState<'publish' | 'profile' | null>(null);
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) => apiGet<StaffSession[]>('/sessions', signal),
  });
  return (
    <>
      <PageHeader title="Sessions" eyebrow="Today and later">
        {doctors.length > 0 && (
          <>
            <Button variant="secondary" onClick={() => setOpen('profile')}>
              Fee and profile
            </Button>
            <Button onClick={() => setOpen('publish')}>Publish session</Button>
          </>
        )}
      </PageHeader>
      <Card>
        <QueryView query={sessions}>
          {(list) =>
            list.length === 0 ? (
              <Empty title="No sessions yet">Publish one so patients can book.</Empty>
            ) : (
              <Table
                head={[
                  'Date',
                  'Time',
                  user.doctorId ? 'Branch' : 'Doctor',
                  'Booked',
                  'Status',
                  'Actions',
                ]}
              >
                {list.map((session) => (
                  <tr key={session.id}>
                    <td className="font-semibold whitespace-nowrap">
                      {dhakaDay(session.startsAt) === dhakaDay()
                        ? 'Today'
                        : formatDate(session.startsAt)}
                    </td>
                    <td className="whitespace-nowrap">
                      {formatTime(session.startsAt)} to {formatTime(session.endsAt)}
                    </td>
                    <td>
                      {user.doctorId ? session.branch : session.doctor}
                      {session.room && (
                        <span className="text-on-surface-variant"> · Room {session.room}</span>
                      )}
                    </td>
                    <td className="tabular-nums">
                      {session.booked} of {session.capacity}
                    </td>
                    <td>
                      <SessionBadge status={session.status} />
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {dhakaDay(session.startsAt) === dhakaDay() && (
                          <Link
                            to={`/queue?session=${session.id}`}
                            className={buttonClass('quiet', 'sm')}
                          >
                            Open queue
                          </Link>
                        )}
                        {session.canManage &&
                          ['SCHEDULED', 'IN_PROGRESS'].includes(session.status) && (
                            <SessionActions session={session} size="sm" />
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </QueryView>
      </Card>
      {open === 'publish' && <PublishModal onClose={() => setOpen(null)} />}
      {open === 'profile' && <DoctorProfileModal doctors={doctors} onClose={() => setOpen(null)} />}
    </>
  );
}
