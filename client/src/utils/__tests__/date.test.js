import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDate, getLogicalDateString, to12HourTime, to24HourTime } from '../date';

describe('date utilities', () => {
  it('uses the prior logical workday before the cutoff hour', () => {
    const input = new Date(2026, 6, 17, 5, 30, 0);
    expect(getLogicalDateString(input, 10)).toBe('2026-07-16');
  });

  it('keeps the current logical workday after the cutoff hour', () => {
    const input = new Date(2026, 6, 17, 10, 30, 0);
    expect(getLogicalDateString(input, 10)).toBe('2026-07-17');
  });

  it('handles invalid dates without throwing', () => {
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('formats numeric values as currency', () => {
    expect(formatCurrency(25000, 'INR')).toMatch(/25,000/);
  });

  it('converts between 12-hour display times and 24-hour time inputs', () => {
    expect(to24HourTime('10:00 AM')).toBe('10:00');
    expect(to24HourTime('2:30 PM')).toBe('14:30');
    expect(to24HourTime('12:00 AM')).toBe('00:00');
    expect(to12HourTime('14:30')).toBe('02:30 PM');
    expect(to12HourTime('00:15')).toBe('12:15 AM');
    expect(to12HourTime('')).toBe('');
  });
});
