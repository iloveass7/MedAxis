const TIME_ZONE = 'Asia/Dhaka';

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, ...options });
  return (value: string | Date) => format.format(new Date(value));
};

export const formatDate = formatter({ weekday: 'short', day: 'numeric', month: 'short' });
export const formatFullDate = formatter({ day: 'numeric', month: 'short', year: 'numeric' });
export const formatTime = formatter({ hour: 'numeric', minute: '2-digit', hour12: true });
export const formatDateTime = (value: string | Date) =>
  `${formatFullDate(value)}, ${formatTime(value)}`;

const taka = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const formatMoney = (paisa: number) => `৳${taka.format(paisa / 100)}`;

/** LAB_RESULT_APPROVED becomes "Lab result approved". */
export function sentenceCase(code: string): string {
  const text = code.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const formatSerial = (serial: number) => `#${String(serial).padStart(2, '0')}`;

/** The calendar day in Dhaka, such as 2026-12-29, whatever the visitor's own time zone. */
export const dhakaDay = (value: string | Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date(value));

export function formatWait(minutes: number): string {
  if (minutes < 1) return 'Any moment now';
  if (minutes < 60) return `About ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `About ${hours} hr${rest ? ` ${rest} min` : ''}`;
}

export function ageFrom(dateOfBirth: string): number {
  const born = new Date(dateOfBirth);
  const now = new Date();
  const hadBirthday =
    now.getMonth() > born.getUTCMonth() ||
    (now.getMonth() === born.getUTCMonth() && now.getDate() >= born.getUTCDate());
  return now.getFullYear() - born.getUTCFullYear() - (hadBirthday ? 0 : 1);
}
