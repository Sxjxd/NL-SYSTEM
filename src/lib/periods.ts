/** Shop dates are Asia/Colombo, which does not use daylight saving. */
const COLOMBO_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export const periodPresets = ["today", "week", "month", "last-month", "custom"] as const;

export type PeriodPreset = (typeof periodPresets)[number];

export type ResolvedPeriod = {
  preset: PeriodPreset;
  label: string;
  start: Date;
  end: Date;
  priorStart: Date;
  priorEnd: Date;
};

export function colomboDay(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function colomboMidnight(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date) - COLOMBO_OFFSET_MS);
}

export function addCalendarDays(day: string, days: number) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shiftMonth(year: number, month: number, delta: number) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function monthLabel(year: number, month: number) {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function isDay(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function resolvePeriod(input: {
  preset: string | undefined;
  now: Date;
  start?: string;
  end?: string;
}): ResolvedPeriod {
  const today = colomboDay(input.now);
  const [year, month, date] = today.split("-").map(Number);
  const preset: PeriodPreset = periodPresets.includes(input.preset as PeriodPreset)
    ? (input.preset as PeriodPreset)
    : "month";

  if (preset === "today") {
    return bounds("today", "Today", today, addCalendarDays(today, 1), addCalendarDays(today, -1), today);
  }

  if (preset === "week") {
    const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    const sinceMonday = weekday === 0 ? 6 : weekday - 1;
    const start = addCalendarDays(today, -sinceMonday);
    const end = addCalendarDays(today, 1);
    const length = sinceMonday + 1;
    return bounds("week", "This week", start, end, addCalendarDays(start, -length), start);
  }

  if (preset === "last-month") {
    const previous = shiftMonth(year, month, -1);
    const before = shiftMonth(year, month, -2);
    const start = `${previous.year}-${pad(previous.month)}-01`;
    const end = `${year}-${pad(month)}-01`;
    const priorStart = `${before.year}-${pad(before.month)}-01`;
    return bounds("last-month", monthLabel(previous.year, previous.month), start, end, priorStart, start);
  }

  if (preset === "custom" && isDay(input.start) && isDay(input.end) && input.start <= input.end) {
    const end = addCalendarDays(input.end, 1);
    const length = Math.round(
      (colomboMidnight(end).getTime() - colomboMidnight(input.start).getTime()) / 86_400_000,
    );
    return bounds(
      "custom",
      `${input.start} to ${input.end}`,
      input.start,
      end,
      addCalendarDays(input.start, -length),
      input.start,
    );
  }

  const start = `${year}-${pad(month)}-01`;
  const end = addCalendarDays(today, 1);
  const previous = shiftMonth(year, month, -1);
  const capped = Math.min(date, daysInMonth(previous.year, previous.month));
  const priorStart = `${previous.year}-${pad(previous.month)}-01`;
  const priorEnd = addCalendarDays(
    `${previous.year}-${pad(previous.month)}-${pad(capped)}`,
    1,
  );
  return bounds("month", "This month", start, end, priorStart, priorEnd);
}

function bounds(
  preset: PeriodPreset,
  label: string,
  startDay: string,
  endDay: string,
  priorStartDay: string,
  priorEndDay: string,
): ResolvedPeriod {
  return {
    preset,
    label,
    start: colomboMidnight(startDay),
    end: colomboMidnight(endDay),
    priorStart: colomboMidnight(priorStartDay),
    priorEnd: colomboMidnight(priorEndDay),
  };
}

export function eachColomboDay(start: Date, end: Date) {
  if (end.getTime() <= start.getTime()) return [];
  const days: string[] = [];
  let day = colomboDay(start);
  const last = colomboDay(new Date(end.getTime() - 1));
  while (day <= last && days.length < 400) {
    days.push(day);
    day = addCalendarDays(day, 1);
  }
  return days;
}
