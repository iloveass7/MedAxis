import type { AppointmentStatus, SessionStatus } from '../lib/types';
import { Badge, type Tone } from './ui';

const appointments: Record<AppointmentStatus, [Tone, string]> = {
  BOOKED: ['info', 'Booked'],
  CHECKED_IN: ['success', 'Checked in'],
  IN_CONSULTATION: ['warning', 'With the doctor'],
  COMPLETED: ['neutral', 'Completed'],
  SKIPPED: ['warning', 'Skipped'],
  NO_SHOW: ['error', 'Did not come'],
  CANCELLED: ['error', 'Cancelled'],
};

const sessions: Record<SessionStatus, [Tone, string]> = {
  SCHEDULED: ['info', 'Scheduled'],
  IN_PROGRESS: ['success', 'In progress'],
  COMPLETED: ['neutral', 'Finished'],
  CANCELLED: ['error', 'Cancelled'],
};

export function AppointmentBadge({ status }: { status: AppointmentStatus }) {
  const [tone, label] = appointments[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function SessionBadge({ status }: { status: SessionStatus }) {
  const [tone, label] = sessions[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function LiveBadge({ live }: { live: boolean }) {
  return (
    <span role="status">
      <Badge tone={live ? 'success' : 'warning'}>
        <span
          className={`mr-1.5 size-1.5 rounded-full ${live ? 'bg-success' : 'bg-warning'}`}
          aria-hidden="true"
        />
        {live ? 'Live' : 'Reconnecting'}
      </Badge>
    </span>
  );
}
