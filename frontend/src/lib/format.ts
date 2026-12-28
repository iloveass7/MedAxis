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
