export const getLogicalDateString = (input = new Date(), cutoffHour = 10) => {
  const date = new Date(input);
  if (date.getHours() < cutoffHour) date.setDate(date.getDate() - 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatDate = (value, options = {}) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...options }).format(date);
};

export const formatCurrency = (value, currency = 'INR') => new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency,
  maximumFractionDigits: 0,
}).format(Number(value || 0));

/** Converts "10:00 AM" / "2:30 PM" / "14:30" into 24-hour "HH:MM" for <input type="time">. */
export const to24HourTime = (value = '') => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const match12 = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let hours = Number(match12[1]);
    const mins = Number(match12[2]);
    const meridiem = match12[3].toUpperCase();
    if (hours < 1 || hours > 12 || mins > 59) return '';
    if (meridiem === 'AM' && hours === 12) hours = 0;
    else if (meridiem === 'PM' && hours !== 12) hours += 12;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  const match24 = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hours = Number(match24[1]);
    const mins = Number(match24[2]);
    if (hours > 23 || mins > 59) return '';
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  return '';
};

/** Converts 24-hour "HH:MM" (from <input type="time">) into readable 12-hour "hh:mm AM/PM". */
export const to12HourTime = (value = '') => {
  const normalized = to24HourTime(value);
  if (!normalized) return '';
  const [h, m] = normalized.split(':').map(Number);
  const meridiem = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${meridiem}`;
};
