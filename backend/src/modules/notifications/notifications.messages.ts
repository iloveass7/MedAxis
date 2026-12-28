import { formatDhaka } from '../../lib/dhaka-time.js';

// Emails are not private. They never mention tests, results, specialties or conditions.

export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'APPOINTMENT_REMINDER'
  | 'TURN_NEAR'
  | 'SESSION_DELAYED'
  | 'SESSION_CANCELLED'
  | 'REPORT_READY'
  | 'REPORT_REMINDER';

export interface Message {
  subject: string;
  body: string;
}

interface Visit {
  doctor: string;
  branch: string;
  startsAt: Date;
  serialNo: number;
  link: string;
}

const compose = (name: string, ...paragraphs: string[]) =>
  [`Dear ${name},`, ...paragraphs, 'MedAxis'].join('\n\n');

export const messages = {
  reportReady: (name: string, branch: string, link: string): Message => ({
    subject: 'A report is ready',
    body: compose(
      name,
      `A report from ${branch} is ready. For your privacy, this email does not say what it is about.`,
      `Sign in to read it: ${link}`,
      'You can also collect a printed copy at the reception desk.',
    ),
  }),
  reportReminder: (name: string, branch: string, link: string): Message => ({
    subject: 'Reminder: a report is waiting for you',
    body: compose(
      name,
      `A report from ${branch} has been ready for a week and has not been opened.`,
      `Sign in to read it: ${link}`,
    ),
  }),
  bookingConfirmed: (name: string, visit: Visit): Message => ({
    subject: `Your serial is ${visit.serialNo} for ${visit.doctor}`,
    body: compose(
      name,
      `Your appointment is booked.\nDoctor: ${visit.doctor}\nBranch: ${visit.branch}\nSession starts: ${formatDhaka(visit.startsAt)}\nSerial: ${visit.serialNo}`,
      `Follow the queue here: ${visit.link}`,
    ),
  }),
  reminder: (name: string, visit: Visit): Message => ({
    subject: `Today: your appointment with ${visit.doctor}`,
    body: compose(
      name,
      `You have serial ${visit.serialNo} with ${visit.doctor} at ${visit.branch}. The session starts ${formatDhaka(visit.startsAt)}.`,
      `Follow the queue before you travel: ${visit.link}`,
    ),
  }),
  turnNear: (name: string, visit: Visit): Message => ({
    subject: 'Your turn is near',
    body: compose(
      name,
      `At most two patients are ahead of you for ${visit.doctor}. Your serial is ${visit.serialNo}. Please be near the room.`,
      `See the queue: ${visit.link}`,
    ),
  }),
  delayed: (name: string, visit: Visit, minutes: number): Message => ({
    subject: `${visit.doctor} is running about ${minutes} minutes late`,
    body: compose(
      name,
      `${visit.doctor} is running about ${minutes} minutes late at ${visit.branch}. Your serial is still ${visit.serialNo}.`,
      `See your new estimated time: ${visit.link}`,
    ),
  }),
  cancelled: (
    name: string,
    visit: Visit,
    alternatives: { branch: string; startsAt: Date }[],
  ): Message => ({
    subject: `Cancelled: ${visit.doctor}, ${formatDhaka(visit.startsAt)}`,
    body: compose(
      name,
      `We are sorry. ${visit.doctor} cannot hold the session at ${visit.branch} on ${formatDhaka(visit.startsAt)}, so your appointment is cancelled. If you have paid, the finance desk will refund you.`,
      alternatives.length > 0
        ? `Other dates for this doctor:\n${alternatives
            .map(({ branch, startsAt }) => `- ${formatDhaka(startsAt)} at ${branch}`)
            .join('\n')}`
        : 'This doctor has no other dates yet, but other doctors may be available.',
      `Book again here. The link does not hold a place: ${visit.link}`,
    ),
  }),
};
