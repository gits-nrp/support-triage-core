const FIXED_HOLIDAYS = [[1, 1], [3, 21], [4, 27], [5, 1], [6, 16], [8, 9], [9, 24], [12, 16], [12, 25], [12, 26]];
const HOLIDAY_CACHE = new Map();

function easterSunday(year) {
  const a = year % 19; const b = Math.floor(year / 100); const c = year % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451); const month = Math.floor((h + l - 7 * m + 114) / 31);
  return new Date(Date.UTC(year, month - 1, ((h + l - 7 * m + 114) % 31) + 1));
}

export function southAfricanHolidays(year) {
  const dates = new Set(FIXED_HOLIDAYS.map(([month, day]) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`));
  const goodFriday = easterSunday(year); goodFriday.setUTCDate(goodFriday.getUTCDate() - 2);
  const familyDay = new Date(goodFriday); familyDay.setUTCDate(familyDay.getUTCDate() + 3);
  for (const date of [goodFriday, familyDay]) dates.add(date.toISOString().slice(0, 10));
  // South African law moves a public holiday that falls on Sunday to Monday.
  for (const date of [...dates]) {
    const [y, m, d] = date.split('-').map(Number); const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (day === 0) { const observed = new Date(Date.UTC(y, m - 1, d + 1)); dates.add(observed.toISOString().slice(0, 10)); }
  }
  return dates;
}

function holidaysFor(year) {
  if (!HOLIDAY_CACHE.has(year)) HOLIDAY_CACHE.set(year, southAfricanHolidays(year));
  return HOLIDAY_CACHE.get(year);
}

function zaParts(date) {
  const shifted = new Date(date.getTime() + 2 * 60 * 60 * 1000); // South Africa has no daylight saving time.
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth(), day: shifted.getUTCDate(), weekday: shifted.getUTCDay(), minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(), dateKey: shifted.toISOString().slice(0, 10) };
}

function isBusinessMinute(date, options) {
  const p = zaParts(date); const holidays = holidaysFor(p.year);
  return p.weekday >= 1 && p.weekday <= 5 && !holidays.has(p.dateKey) && p.minute >= options.startMinute && p.minute < options.endMinute;
}

export function businessMinutesBetween(startAt, endAt, config = {}) {
  const start = Date.parse(startAt); const end = Date.parse(endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const startMinute = Number(config.startMinute ?? 8 * 60); const endMinute = Number(config.endMinute ?? 17 * 60);
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || startMinute < 0 || endMinute > 1440 || startMinute >= endMinute) throw new Error('Business hours must be valid minutes within a day');
  let total = 0;
  const first = new Date(start + 2 * 60 * 60 * 1000); first.setUTCHours(0, 0, 0, 0);
  const last = new Date(end + 2 * 60 * 60 * 1000); last.setUTCHours(0, 0, 0, 0);
  for (let day = new Date(first); day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    const key = day.toISOString().slice(0, 10); const weekday = day.getUTCDay();
    if (weekday < 1 || weekday > 5 || holidaysFor(day.getUTCFullYear()).has(key)) continue;
    const open = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, startMinute) - 2 * 60 * 60 * 1000;
    const close = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, endMinute) - 2 * 60 * 60 * 1000;
    total += Math.max(0, Math.min(end, close) - Math.max(start, open)) / 60000;
  }
  return Math.floor(total);
}

export function businessDueAt(startAt, targetMinutes, config = {}) {
  const target = Number(targetMinutes); if (!Number.isFinite(target) || target < 0) throw new Error('SLA target must be a non-negative number of minutes');
  let cursor = Date.parse(startAt); if (!Number.isFinite(cursor)) throw new Error('SLA start time is invalid');
  const startMinute = Number(config.startMinute ?? 480); const endMinute = Number(config.endMinute ?? 1020);
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || startMinute < 0 || endMinute > 1440 || startMinute >= endMinute) throw new Error('Business hours must be valid minutes within a day');
  const opts = { startMinute, endMinute }; let left = target;
  cursor = Math.ceil(cursor / 60000) * 60000;
  // Bound to 10 years to fail closed on malformed or unreasonable targets.
  const limit = cursor + 10 * 366 * 24 * 60 * 60000;
  while (left > 0 && cursor < limit) { if (isBusinessMinute(new Date(cursor), opts)) left -= 1; cursor += 60000; }
  if (left > 0) throw new Error('SLA target exceeds supported calendar range');
  return new Date(cursor).toISOString();
}
