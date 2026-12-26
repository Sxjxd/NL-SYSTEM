import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import {
  ACTIVITY_AREAS,
  activityWhere,
  colomboWeekStart,
  formatActivityTime,
  formatAuditChange,
} from "@/lib/activity-query";
import { colomboDay } from "@/lib/periods";
import { formatLkr } from "@/lib/format";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

const labels: Record<string, string> = {
  all: "All",
  stock: "Stock",
  prices: "Prices",
  payments: "Payments",
  sales: "Sales",
  preorders: "Pre-orders",
  purchases: "Purchases",
  products: "Products",
  access: "Access",
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams?: Promise<{ area?: string; person?: string; day?: string }>;
}) {
  await requireCapability("audit");
  const sp = (await searchParams) ?? {};
  const area = ACTIVITY_AREAS.includes(sp.area as (typeof ACTIVITY_AREAS)[number]) ? sp.area! : "all";
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : "";
  const person = sp.person ?? "";
  const now = new Date();
  const today = colomboDay(now);
  const weekStart = colomboWeekStart(now);
  const todayWhere = activityWhere({ day: today, now });
  const weekWhere = {
    createdAt: {
      gte: activityWhere({ day: weekStart }).createdAt
        ? (activityWhere({ day: weekStart }).createdAt as { gte: Date }).gte
        : now,
      lt: (activityWhere({ day: today }).createdAt as { lt: Date }).lt,
    },
  };

  const [logs, people, todayCount, weekCount] = await Promise.all([
    prisma.auditLog.findMany({
      where: activityWhere({ area, person, day: day || null, now }),
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.auditLog.findMany({
      distinct: ["actorName"],
      select: { actorName: true },
      orderBy: { actorName: "asc" },
    }),
    prisma.auditLog.count({ where: todayWhere }),
    prisma.auditLog.count({ where: weekWhere }),
  ]);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Activity</PageTitle>
          <PageDescription>Who changed stock, prices, payments, and access.</PageDescription>
        </div>
      </PageHeader>
      <section className="grid grid-cols-2 overflow-hidden rounded-2xl border border-zinc-200 bg-white sm:grid-cols-3">
        <Stat label="Today" value={String(todayCount)} />
        <Stat label="This week" value={String(weekCount)} />
        <Stat label="People" value={String(people.length)} />
      </section>
      <div className="flex gap-1.5 overflow-x-auto">
        {ACTIVITY_AREAS.map((value) => (
          <a
            key={value}
            href={query({ area: value, person, day })}
            aria-current={area === value ? "page" : undefined}
            className={cn(
              "inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-medium",
              area === value ? "bg-zinc-950 text-white" : "border border-zinc-200 bg-white text-zinc-700",
            )}
          >
            {labels[value]}
          </a>
        ))}
      </div>
      <form className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end" action="/activity">
        <input type="hidden" name="area" value={area} />
        <Select name="person" defaultValue={person} aria-label="Person" className="w-full sm:w-auto sm:min-w-[16rem]">
          <option value="">Everyone</option>
          {people.map((row) => (
            <option key={row.actorName} value={row.actorName}>
              {row.actorName}
            </option>
          ))}
        </Select>
        <Input name="day" type="date" defaultValue={day} aria-label="Date" className="w-full sm:w-48" />
        <Button type="submit" variant="outline" size="sm">
          Filter
        </Button>
      </form>
      {logs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-500">
          Nothing recorded for this filter.
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((row) => {
            const before = asRecord(row.before);
            const after = asRecord(row.after);
            const change = formatAuditChange(before, after, formatLkr);
            return (
              <article key={row.id} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
                <p className="text-sm font-medium text-zinc-950">{row.summary}</p>
                <p className="text-xs text-zinc-500">
                  {row.actorName} · {formatActivityTime(row.createdAt)}
                </p>
                {change ? <p className="mt-1 text-xs text-zinc-500">{change}</p> : null}
              </article>
            );
          })}
        </div>
      )}
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-r border-zinc-100 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function query(input: { area: string; person: string; day: string }) {
  const params = new URLSearchParams();
  if (input.area !== "all") params.set("area", input.area);
  if (input.person) params.set("person", input.person);
  if (input.day) params.set("day", input.day);
  const text = params.toString();
  return text ? `/activity?${text}` : "/activity";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
