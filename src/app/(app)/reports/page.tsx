import Link from "next/link";
import { formatLkr, formatPct } from "@/lib/format";
import { percentDelta } from "@/lib/dashboard";
import { colomboDay, resolvePeriod } from "@/lib/periods";
import { loadSalesReport } from "@/lib/sales-report-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

const presets = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["last-month", "Last month"],
] as const;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string; start?: string; end?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const period = resolvePeriod({ preset: sp.period, now: new Date(), start: sp.start, end: sp.end });
  const report = await loadSalesReport(period);
  const current = report.current;
  const prior = report.prior;
  const query = new URLSearchParams({
    period: period.preset,
    ...(period.preset === "custom" && sp.start && sp.end ? { start: sp.start, end: sp.end } : {}),
  });
  const slow = [...current.products]
    .filter((row) => row.qty > 0)
    .sort((a, b) => a.qty - b.qty)
    .filter((row) => !current.products.slice(0, 3).some((top) => top.key === row.key))
    .slice(0, 5);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Sales & profit</PageTitle>
          <PageDescription>
            {period.label}. Compared with the previous period. Amounts are in LKR.
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={`/api/reports/sales?${query.toString()}`}>
              Download CSV
            </Link>
          </Button>
        </PageActions>
      </PageHeader>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {presets.map(([value, label]) => (
          <Link
            key={value}
            href={`/reports?period=${value}`}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-sm",
              period.preset === value
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-700",
            )}
          >
            {label}
          </Link>
        ))}
      </div>
      <form className="grid grid-cols-2 gap-2 sm:flex" action="/reports">
        <input type="hidden" name="period" value="custom" />
        <input
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
          type="date"
          name="start"
          defaultValue={sp.start ?? colomboDay(period.start)}
          aria-label="From"
        />
        <input
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm"
          type="date"
          name="end"
          defaultValue={sp.end ?? colomboDay(new Date(period.end.getTime() - 1))}
          aria-label="To"
        />
        <Button type="submit" variant="outline" size="sm">
          Custom
        </Button>
      </form>

      {current.orders === 0 && current.expenses === 0 ? (
        <EmptyState
          title="Nothing in this period"
          description="Sales, refunds, and expenses for these dates will show up here."
        />
      ) : null}

      {current.missingCostUnits > 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {current.missingCostUnits} sold {current.missingCostUnits === 1 ? "unit has" : "units have"} no cost.
          Margin is hidden so it is not invented. Profit includes that revenue with zero cost.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Revenue" value={formatLkr(current.revenue)} delta={percentDelta(current.revenue, prior.revenue)} />
        <Kpi label="Orders" value={String(current.orders)} delta={percentDelta(current.orders, prior.orders)} hint={`${current.units} units · ${formatLkr(current.averageOrderValue)} average`} />
        {report.showProfit ? (
          <Kpi label="Gross profit" value={formatLkr(current.grossProfit)} delta={percentDelta(current.grossProfit, prior.grossProfit)} hint={current.margin == null ? "Margin hidden" : formatPct(current.margin)} />
        ) : null}
        {report.showProfit ? (
          <Kpi label="Net profit" value={formatLkr(current.netProfit)} delta={percentDelta(current.netProfit, prior.netProfit)} hint={`Expenses ${formatLkr(current.expenses)}`} negative={current.netProfit < 0} />
        ) : (
          <Kpi label="Expenses" value={formatLkr(current.expenses)} delta={percentDelta(current.expenses, prior.expenses)} invert />
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Daily sales</CardTitle>
        </CardHeader>
        <CardContent>
          <Trend days={current.trend} />
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cash in this period</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Row label="Collected" value={formatLkr(current.collected)} />
            {current.collectedByMethod.map((method) => (
              <Row key={method.method} label={method.label} value={formatLkr(method.amount)} muted />
            ))}
            <Row label="Refunds" value={formatLkr(current.refunds)} />
            <Row label="Net cash" value={formatLkr(current.netCash)} />
            {current.voidedCollected > 0 ? (
              <p className="text-xs text-zinc-500">
                {formatLkr(current.voidedCollected)} of removed payments are excluded.
              </p>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Where the money sits now</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Row label="Customers still owe" value={formatLkr(report.outstanding)} />
            <Row label="Pre-order deposits held" value={formatLkr(report.preOrderDeposits)} muted />
            <Row label="Still due on those pre-orders" value={formatLkr(report.preOrderDue)} muted />
            <Row label="Owed to suppliers" value={formatLkr(report.supplierOwed)} />
            {report.showProfit ? <Row label="Stock at cost" value={formatLkr(report.stockValue)} /> : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Split title="In stock" orders={current.inStock.orders} revenue={current.inStock.revenue} profit={current.inStock.grossProfit} showProfit={report.showProfit} />
        <Split title="Pre-order" orders={current.preOrder.orders} revenue={current.preOrder.revenue} profit={current.preOrder.grossProfit} showProfit={report.showProfit} />
      </div>

      <Breakdown title="Best sellers" rows={current.products.slice(0, 8)} showProfit={report.showProfit} empty="No sales in this period." />
      <Breakdown title="By brand" rows={current.brands} showProfit={report.showProfit} empty="No sales in this period." />
      <Breakdown title="By sport" rows={current.categories} showProfit={report.showProfit} empty="No sales in this period." />
      <Breakdown title="By size" rows={current.sizes} showProfit={report.showProfit} empty="No sales in this period." />
      <Breakdown title="By channel" rows={current.channels} showProfit={report.showProfit} empty="No sales in this period." />

      {slow.length > 0 ? (
        <Breakdown title="Slow movers" rows={slow} showProfit={report.showProfit} empty="" />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Dead stock</CardTitle>
        </CardHeader>
        <CardContent>
          {report.deadStock.length === 0 ? (
            <p className="text-sm text-zinc-500">Everything on the shelf sold at least once in this period.</p>
          ) : (
            <ul className="space-y-2">
              {report.deadStock.map((row) => (
                <li key={row.sku} className="flex items-start justify-between gap-3 text-sm">
                  <span>
                    {row.label}
                    <span className="block text-xs text-zinc-500">{row.onHand} on hand</span>
                  </span>
                  {report.showProfit ? <span className="tabular-nums">{formatLkr(row.value)}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Low stock, after incoming orders</CardTitle>
        </CardHeader>
        <CardContent>
          {report.lowStock.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing is at or under its reorder point once open purchase orders are counted.</p>
          ) : (
            <ul className="space-y-2">
              {report.lowStock.map((row) => (
                <li key={row.sku} className="text-sm">
                  <div>{row.label}</div>
                  <div className="text-xs text-zinc-500">
                    {row.onHand} on hand · {row.incoming} coming · reorder {row.reorderPoint}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Still to collect</CardTitle>
        </CardHeader>
        <CardContent>
          {report.openRows.length === 0 ? (
            <p className="text-sm text-zinc-500">No open balance.</p>
          ) : (
            <ul className="space-y-2">
              {report.openRows.map((row) => (
                <li key={row.invoiceNo} className="flex items-center justify-between gap-3 text-sm">
                  <Link href={`/sales/${encodeURIComponent(row.invoiceNo.replace("#", ""))}`} className="hover:underline">
                    {row.invoiceNo}
                    {row.customer ? <span className="text-zinc-500"> · {row.customer}</span> : null}
                  </Link>
                  <Badge tone="warning">{formatLkr(row.balance)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}

function Kpi({
  label,
  value,
  hint,
  delta,
  invert,
  negative,
}: {
  label: string;
  value: string;
  hint?: string;
  delta: { pct: number | null; direction: "up" | "down" | "flat" };
  invert?: boolean;
  negative?: boolean;
}) {
  const favorable = delta.direction === "flat" ? null : invert ? delta.direction === "down" : delta.direction === "up";
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
          <span className={cn("text-[11px] font-medium", favorable == null ? "text-zinc-400" : favorable ? "text-emerald-700" : "text-rose-700")}>
            {delta.pct == null ? (delta.direction === "flat" ? "—" : "New") : formatPct(Math.abs(delta.pct))}
          </span>
        </div>
        <div className={cn("mt-1 text-lg font-semibold tabular-nums", negative && "text-rose-700")}>{value}</div>
        {hint ? <div className="mt-0.5 text-xs text-zinc-500">{hint}</div> : null}
      </CardContent>
    </Card>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className={muted ? "text-zinc-500" : "text-zinc-800"}>{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

function Split({
  title,
  orders,
  revenue,
  profit,
  showProfit,
}: {
  title: string;
  orders: number;
  revenue: number;
  profit: number;
  showProfit: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{title}</div>
        <div className="mt-1 text-lg font-semibold tabular-nums">{formatLkr(revenue)}</div>
        <div className="text-xs text-zinc-500">
          {orders} orders{showProfit ? ` · ${formatLkr(profit)} profit` : ""}
        </div>
      </CardContent>
    </Card>
  );
}

function Breakdown({
  title,
  rows,
  showProfit,
  empty,
}: {
  title: string;
  rows: { key: string; label: string; qty: number; revenue: number; grossProfit: number; missingCostUnits: number }[];
  showProfit: boolean;
  empty: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-500">{empty}</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {rows.map((row) => (
              <li key={row.key} className="flex items-start justify-between gap-3 py-2 text-sm">
                <span>
                  {row.label}
                  <span className="block text-xs text-zinc-500">
                    {row.qty} units
                    {row.missingCostUnits > 0 ? " · cost missing" : ""}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  <span className="block font-medium">{formatLkr(row.revenue)}</span>
                  {showProfit ? <span className="block text-xs text-zinc-500">{formatLkr(row.grossProfit)} profit</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Trend({ days }: { days: { day: string; revenue: number }[] }) {
  const peak = Math.max(1, ...days.map((day) => day.revenue));
  if (days.length === 0) return <p className="text-sm text-zinc-500">No days in this period.</p>;
  const showLabels = days.length <= 14;
  return (
    <div className="flex h-36 items-end gap-2" aria-label="Daily revenue">
      {days.map((day) => (
        <div key={day.day} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1" title={`${day.day}: ${formatLkr(day.revenue)}`}>
          <div className="flex min-h-0 flex-1 items-end">
            <div
              className="w-full rounded-t bg-zinc-900"
              style={{ height: `${day.revenue === 0 ? 0 : Math.max(8, (day.revenue / peak) * 100)}%` }}
            />
          </div>
          {showLabels ? (
            <div className="truncate text-center text-[10px] text-zinc-500">{day.day.slice(5)}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
