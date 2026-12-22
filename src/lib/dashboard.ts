import { addCalendarDays, colomboDay, colomboMidnight } from "@/lib/periods";

export type PeriodBounds = {
  start: Date;
  end: Date;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function nextMonthStart(yyyyMm: string) {
  const [year, month] = yyyyMm.split("-").map(Number);
  if (month === 12) return `${year + 1}-01-01`;
  return `${year}-${pad(month + 1)}-01`;
}

/** Inclusive Colombo calendar-month window. */
export function monthBounds(yyyyMm: string): PeriodBounds {
  const startDay = `${yyyyMm}-01`;
  return {
    start: colomboMidnight(startDay),
    end: new Date(colomboMidnight(nextMonthStart(yyyyMm)).getTime() - 1),
  };
}

export function previousMonth(yyyyMm: string) {
  const [year, month] = yyyyMm.split("-").map(Number);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${pad(month - 1)}`;
}

/** Inclusive Colombo day window. Swaps the dates when From is after To. */
export function inclusiveDayBounds(startDay: string, endDay: string) {
  const ordered =
    startDay <= endDay
      ? { startDay, endDay }
      : { startDay: endDay, endDay: startDay };
  return {
    ...ordered,
    start: colomboMidnight(ordered.startDay),
    end: new Date(colomboMidnight(addCalendarDays(ordered.endDay, 1)).getTime() - 1),
  };
}

export function defaultDashboardMonth(now: Date) {
  return colomboDay(now).slice(0, 7);
}

/** The immediately preceding window of the same length as [start, end]. */
export function priorPeriodBounds(start: Date, end: Date) {
  const periodMs = end.getTime() - start.getTime();
  const priorEnd = new Date(start.getTime() - 1);
  const priorStart = new Date(priorEnd.getTime() - periodMs);
  return { start: priorStart, end: priorEnd };
}

export type PeriodDelta = {
  /** Fractional change, e.g. 0.12 for +12%. Null when there's nothing meaningful to compare. */
  pct: number | null;
  direction: "up" | "down" | "flat";
};

/** Percentage change of `current` vs `prior`, guarding the zero-baseline case. */
export function percentDelta(current: number, prior: number): PeriodDelta {
  if (prior === 0) {
    if (current === 0) return { pct: null, direction: "flat" };
    return { pct: null, direction: current > 0 ? "up" : "down" };
  }
  const pct = (current - prior) / Math.abs(prior);
  const direction = pct > 0.0005 ? "up" : pct < -0.0005 ? "down" : "flat";
  return { pct, direction };
}
