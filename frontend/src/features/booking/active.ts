import type { AppointmentStatus, MyAppointment } from '../../lib/types';

const activeStatuses: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'SKIPPED'];

/** Whether the patient still has a place in this queue. */
export const isActive = (appointment: MyAppointment) => activeStatuses.includes(appointment.status);
