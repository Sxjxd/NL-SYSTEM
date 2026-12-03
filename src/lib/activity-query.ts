import { colomboMidnight, addCalendarDays, colomboDay } from "@/lib/periods";

export const ACTIVITY_AREAS = [
  "all",
  "stock",
  "prices",
  "payments",
  "sales",
  "preorders",
  "purchases",
  "products",
  "access",
] as const;

export type ActivityArea = (typeof ACTIVITY_AREAS)[number];

const AREA_WHERE: Record<Exclude<ActivityArea, "all">, Record<string, unknown>> = {
  stock: { action: { startsWith: "stock." } },
  prices: {
    OR: [
      { action: { startsWith: "price." } },
      { action: { startsWith: "product." } },
      { action: { startsWith: "catalog." } },
    ],
  },
  payments: {
    OR: [{ action: { startsWith: "payment." } }, { action: { startsWith: "supplierPayment." } }],
  },
  sales: { action: { startsWith: "sale." } },
  preorders: { action: { startsWith: "preorder." } },
  purchases: { action: { startsWith: "purchase." } },
  products: {
    OR: [{ action: { startsWith: "product." } }, { action: { startsWith: "catalog." } }],
  },
  access: {
    OR: [{ action: { startsWith: "team." } }, { action: { startsWith: "apikey." } }],
  },
};

export function activityDayBounds(day: string) {
  return { gte: colomboMidnight(day), lt: colomboMidnight(addCalendarDays(day, 1)) };
}

export function activityWhere(input: {
  area?: string | null;
  person?: string | null;
  day?: string | null;
  now?: Date;
  timeZone?: string;
}) {
  const area = (input.area ?? "all") as ActivityArea;
  const where: Record<string, unknown> = {};
  if (area !== "all" && AREA_WHERE[area]) Object.assign(where, AREA_WHERE[area]);
  if (input.person) where.actorName = input.person;
  if (input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day)) {
    where.createdAt = activityDayBounds(input.day);
  }
  return where;
}

export function colomboWeekStart(now: Date) {
  const today = colomboDay(now);
  const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  const sinceMonday = weekday === 0 ? 6 : weekday - 1;
  return addCalendarDays(today, -sinceMonday);
}

export function formatActivityTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("day")} ${read("month")}, ${read("hour")}:${read("minute")}`;
}

const MONEY_FIELDS = new Set([
  "amount",
  "unitPrice",
  "targetPrice",
  "discountAmount",
  "refundAmount",
  "total",
  "revenue",
]);

export function formatAuditChange(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  formatMoney: (amount: number) => string,
) {
  const keys = Object.keys(after ?? before ?? {}).slice(0, 4);
  return keys
    .map((key) => {
      const left = before?.[key];
      const right = after?.[key];
      const render = (value: unknown) => {
        if (typeof value === "number" && MONEY_FIELDS.has(key)) return formatMoney(value);
        if (value == null || value === "") return "—";
        return String(value);
      };
      return `${key}: ${render(left)} → ${render(right)}`;
    })
    .join(" · ");
}
