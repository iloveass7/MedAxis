import type { AppointmentStatus, LabStage, SessionStatus } from '../lib/types';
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

export const labStageNames: Record<LabStage, string> = {
  ORDERED: 'Ordered',
  SAMPLE_COLLECTED: 'Sample collected',
  PROCESSING: 'Processing',
  RESULT_ENTERED: 'Waiting for approval',
  APPROVED: 'Report ready',
  DELIVERED: 'Delivered',
};

const labTones: Record<LabStage, Tone> = {
  ORDERED: 'neutral',
  SAMPLE_COLLECTED: 'info',
  PROCESSING: 'warning',
  RESULT_ENTERED: 'error',
  APPROVED: 'success',
  DELIVERED: 'neutral',
};

export function LabBadge({ stage }: { stage: LabStage }) {
  return <Badge tone={labTones[stage]}>{labStageNames[stage]}</Badge>;
}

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
