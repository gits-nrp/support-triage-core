import { businessDueAt, businessMinutesBetween, southAfricanHolidays } from '../src/sla-calendar.js';

describe('South African SLA business calendar', () => {
  test('counts weekday time only inside Johannesburg business hours', () => {
    expect(businessMinutesBetween('2026-12-17T06:00:00Z', '2026-12-17T07:30:00Z')).toBe(90);
  });

  test('excludes weekends, Good Friday, and observed Sunday public holidays', () => {
    expect(businessMinutesBetween('2026-04-02T06:00:00Z', '2026-04-07T06:00:00Z')).toBe(540);
    expect(southAfricanHolidays(2027)).toContain('2027-12-27');
  });

  test('calculates a business due time across days and holidays', () => {
    expect(businessDueAt('2026-12-17T14:00:00Z', 120)).toBe('2026-12-18T07:00:00.000Z');
  });

  test('supports configured business hours and validates invalid calendar config', () => {
    expect(businessMinutesBetween('2026-12-17T07:00:00Z', '2026-12-17T08:00:00Z', { startMinute: 540, endMinute: 1020 })).toBe(60);
    expect(() => businessMinutesBetween('2026-12-17T07:00:00Z', '2026-12-17T09:00:00Z', { startMinute: 1000, endMinute: 900 })).toThrow('Business hours');
  });
});
