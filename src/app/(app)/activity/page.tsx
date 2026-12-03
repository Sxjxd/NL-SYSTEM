import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

const areas = [
  ["all", "All"],
  ["stock", "Stock"],
  ["money", "Money"],
  ["products", "Products"],
  ["team", "Team"],
] as const;

const areaTypes: Record<string, string[]> = {
  stock: ["Stock", "PurchaseOrder"],
  money: ["Payment", "Invoice", "SupplierPayment", "Expense"],
  products: ["Product", "Variant"],
  team: ["Membership"],
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams?: Promise<{ area?: string; person?: string; day?: string }>;
}) {
  await requireCapability("audit");
  const sp = (await searchParams) ?? {};
  const area = areas.some(([value]) => value === sp.area) ? sp.area! : "all";
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : "";
  const person = sp.person ?? "";

  const logs = await prisma.auditLog.findMany({
    where: {
      ...(area !== "all" ? { entityType: { in: areaTypes[area] ?? [] } } : {}),
      ...(person ? { actorName: person } : {}),
      ...(day
        ? {
            createdAt: {
              gte: new Date(`${day}T00:00:00.000Z`),
              lt: new Date(`${day}T23:59:59.999Z`),
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
  const people = await prisma.auditLog.findMany({
    distinct: ["actorName"],
    select: { actorName: true },
    orderBy: { actorName: "asc" },
  });
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = logs.filter((row) => row.createdAt.toISOString().slice(0, 10) === today).length;

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Activity</PageTitle>
          <PageDescription>Who changed stock, money, products, and access. Nothing here is deleted.</PageDescription>
        </div>
      </PageHeader>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Shown" value={String(logs.length)} />
        <Stat label="Today" value={String(todayCount)} />
        <Stat label="People" value={String(people.length)} />
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {areas.map(([value, label]) => (
          <Link
            key={value}
            href={query({ area: value, person, day })}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-sm",
              area === value ? "border-zinc-950 bg-zinc-950 text-white" : "border-zinc-200 bg-white",
            )}
          >
            {label}
          </Link>
        ))}
      </div>
      <form className="flex flex-wrap gap-2" action="/activity">
        <input type="hidden" name="area" value={area} />
        <select name="person" defaultValue={person} className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-sm" aria-label="Person">
          <option value="">Everyone</option>
          {people.map((row) => (
            <option key={row.actorName} value={row.actorName}>
              {row.actorName}
            </option>
          ))}
        </select>
        <input name="day" type="date" defaultValue={day} className="h-9 rounded-lg border border-zinc-200 bg-white px-2 text-sm" aria-label="Date" />
        <button type="submit" className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm">
          Filter
        </button>
      </form>
      <div className="space-y-2">
        {logs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 bg-white px-4 py-8 text-center text-sm text-zinc-500">
            No activity for this filter yet.
          </p>
        ) : (
          logs.map((row) => (
            <article key={row.id} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">
                    {row.actorName} · {labelAction(row.action)}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {row.entityType}
                    {row.entityId ? ` · ${row.entityId.slice(0, 8)}` : ""}
                  </div>
                </div>
                <time className="shrink-0 text-xs text-zinc-500">{row.createdAt.toISOString().slice(0, 16).replace("T", " ")}</time>
              </div>
            </article>
          ))
        )}
      </div>
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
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

function labelAction(action: string) {
  return action.replaceAll(".", " ").replaceAll("_", " ");
}
