import Link from "next/link";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { invoiceStatsFromRecord, salesLedgerInclude } from "@/lib/invoice-queries";
import { formatLkr, formatPct } from "@/lib/format";
import {
  defaultDashboardMonth,
  inclusiveDayBounds,
  monthBounds,
  percentDelta,
  previousMonth,
  priorPeriodBounds,
  type PeriodDelta,
} from "@/lib/dashboard";
import { addCalendarDays, colomboDay } from "@/lib/periods";
import { canViewProfit } from "@/lib/permissions";
import { currentMembershipRole } from "@/lib/sales-report-data";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { Table, TBody, THead, TD, TH } from "@/components/ui/table";
import { DashboardFilters } from "./DashboardFilters";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

function monthLabel(yyyyMm: string) {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{
    month?: string;
    mode?: "month" | "range";
    start?: string;
    end?: string;
  }>;
}) {
  await requireCapability("sales");
  const sp = (await searchParams) ?? {};
  const now = new Date();
  const defaultMonth = defaultDashboardMonth(now);

  const mode = sp.mode === "range" ? "range" : "month";
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : defaultMonth;

  const today = colomboDay(now);
  const defaultRangeEnd = today;
  const defaultRangeStart = addCalendarDays(today, -365);

  const requestedStart = sp.start && /^\d{4}-\d{2}-\d{2}$/.test(sp.start) ? sp.start : defaultRangeStart;
  const requestedEnd = sp.end && /^\d{4}-\d{2}-\d{2}$/.test(sp.end) ? sp.end : defaultRangeEnd;
  const range = inclusiveDayBounds(requestedStart, requestedEnd);
  const rangeStart = range.startDay;
  const rangeEnd = range.endDay;

  const bounds = mode === "range" ? range : monthBounds(month);
  const priorBounds =
    mode === "range" ? priorPeriodBounds(bounds.start, bounds.end) : monthBounds(previousMonth(month));

  const [invoices, expenseAgg, priorInvoices, priorExpenseAgg] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        issuedDate: { gte: bounds.start, lte: bounds.end },
        status: { in: ["ISSUED", "RETURNED"] },
      },
      include: salesLedgerInclude,
      orderBy: { issuedDate: "desc" },
    }),
    prisma.expense.aggregate({
      where: { date: { gte: bounds.start, lte: bounds.end } },
      _sum: { amount: true },
    }),
    prisma.invoice.findMany({
      where: {
        issuedDate: { gte: priorBounds.start, lte: priorBounds.end },
        status: { in: ["ISSUED", "RETURNED"] },
      },
      include: salesLedgerInclude,
    }),
    prisma.expense.aggregate({
      where: { date: { gte: priorBounds.start, lte: priorBounds.end } },
      _sum: { amount: true },
    }),
  ]);

  function summarize(records: typeof invoices, expenseSum: number) {
    let revenue = 0, cogs = 0, missingCostInvoices = 0;
    for (const inv of records) {
      const s = invoiceStatsFromRecord(inv);
      revenue += s.revenue;
      cogs += s.cogs;
      if (s.missingCost) missingCostInvoices += 1;
    }
    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - expenseSum;
    const margin = revenue !== 0 ? grossProfit / revenue : 0;
    return { revenue, cogs, grossProfit, totalExpenses: expenseSum, netProfit, margin, missingCostInvoices };
  }

  const current = summarize(invoices, expenseAgg._sum.amount ?? 0);
  const prior = summarize(priorInvoices, priorExpenseAgg._sum.amount ?? 0);
  const { revenue, cogs, grossProfit, totalExpenses, netProfit, margin, missingCostInvoices } = current;
  const costIncomplete = missingCostInvoices > 0;
  const showProfit = canViewProfit(await currentMembershipRole());

  const deltas = {
    revenue: percentDelta(current.revenue, prior.revenue),
    cogs: percentDelta(current.cogs, prior.cogs),
    grossProfit: percentDelta(current.grossProfit, prior.grossProfit),
    margin: percentDelta(current.margin, prior.margin),
    totalExpenses: percentDelta(current.totalExpenses, prior.totalExpenses),
    netProfit: percentDelta(current.netProfit, prior.netProfit),
  };

  const periodLabel =
    mode === "range"
      ? `${rangeStart} → ${rangeEnd}`
      : monthLabel(month);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Dashboard</PageTitle>
          <PageDescription>
            {periodLabel}
            {" · "}
            {invoices.length} invoice{invoices.length !== 1 ? "s" : ""}
          </PageDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href="/reports">{showProfit ? "Sales & profit" : "Sales"}</Link>
        </Button>
      </PageHeader>

      {/* Filter card */}
      <Card>
        <DashboardFilters
          mode={mode}
          month={month}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
        />
      </Card>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Revenue" value={formatLkr(revenue)} delta={deltas.revenue} />
        {showProfit ? (
          <>
            <StatCard
              label="COGS"
              value={costIncomplete ? "Cost missing" : formatLkr(cogs)}
              sub={costIncomplete ? undefined : `${formatPct(cogs / (revenue || 1))} of rev`}
              delta={costIncomplete ? undefined : deltas.cogs}
              invert
            />
            <StatCard
              label="Gross Profit"
              value={costIncomplete ? "Cost missing" : formatLkr(grossProfit)}
              sub={costIncomplete ? `${missingCostInvoices} invoice${missingCostInvoices === 1 ? "" : "s"} have no cost` : undefined}
              highlight
              delta={costIncomplete ? undefined : deltas.grossProfit}
            />
            <StatCard
              label="Margin"
              value={costIncomplete ? "—" : formatPct(margin)}
              delta={costIncomplete ? undefined : deltas.margin}
            />
            <StatCard label="Expenses" value={formatLkr(totalExpenses)} delta={deltas.totalExpenses} invert />
            <StatCard
              label="Net Profit"
              value={costIncomplete ? "Cost missing" : formatLkr(netProfit)}
              highlight
              negative={!costIncomplete && netProfit < 0}
              delta={costIncomplete ? undefined : deltas.netProfit}
            />
          </>
        ) : null}
      </div>
      <div className="text-[11px] text-zinc-400">
        vs. previous {mode === "range" ? "period of the same length" : "month"} (
        {colomboDay(priorBounds.start)} → {colomboDay(priorBounds.end)})
      </div>

      {/* Invoice list */}
      <Card>
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <div className="text-sm font-semibold text-zinc-950">
            Invoices
            <span className="ml-2 text-xs font-normal text-zinc-400">
              {invoices.length > 20
                ? `showing 20 of ${invoices.length}`
                : invoices.length}
            </span>
          </div>
          <Link
            prefetch={false}
            href="/sales"
            className="text-xs text-zinc-500 hover:underline"
          >
            View all →
          </Link>
        </div>
        <div className="divide-y divide-zinc-100 md:hidden">
          {invoices.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-zinc-400">No invoices for this period.</p>
          ) : (
            invoices.slice(0, 20).map((inv) => {
              const stats = invoiceStatsFromRecord(inv);
              const slug = encodeURIComponent(inv.invoiceNo.replace("#", ""));
              return (
                <Link
                  key={inv.id}
                  prefetch={false}
                  href={`/sales/${slug}`}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <span>
                    <span className="block font-medium">{inv.invoiceNo}</span>
                    <span className="block text-xs text-zinc-500">
                      {inv.customer?.name ?? "No customer"} · {colomboDay(inv.issuedDate)}
                    </span>
                  </span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block font-medium">{formatLkr(stats.revenue)}</span>
                    {showProfit ? (
                      <span className="block text-xs text-zinc-500">
                        {stats.missingCost ? "Cost missing" : formatLkr(stats.gp)}
                      </span>
                    ) : null}
                  </span>
                </Link>
              );
            })
          )}
        </div>
        <div className="hidden overflow-auto md:block">
          <Table>
            <THead>
              <tr>
                <TH>Date</TH>
                <TH>Invoice</TH>
                <TH>Customer</TH>
                <TH>Status</TH>
                <TH align="right">Revenue</TH>
                {showProfit ? <TH align="right">GP</TH> : null}
              </tr>
            </THead>
            <TBody>
              {invoices.length === 0 ? (
                <tr>
                  <TD className="py-8 text-center text-zinc-400" colSpan={6}>
                    No invoices for this period.
                  </TD>
                </tr>
              ) : (
                invoices.slice(0, 20).map((inv) => {
                  const stats = invoiceStatsFromRecord(inv);
                  const slug = encodeURIComponent(inv.invoiceNo.replace("#", ""));
                  return (
                    <tr key={inv.id} className="hover:bg-zinc-50">
                      <TD className="whitespace-nowrap text-xs text-zinc-500">
                        {colomboDay(inv.issuedDate)}
                      </TD>
                      <TD className="whitespace-nowrap">
                        <Link
                          prefetch={false}
                          href={`/sales/${slug}`}
                          className="font-semibold text-zinc-900 hover:underline"
                        >
                          {inv.invoiceNo}
                        </Link>
                      </TD>
                      <TD className="max-w-[140px] truncate text-zinc-700">
                        {inv.customer?.name ?? <span className="text-zinc-400">—</span>}
                      </TD>
                      <TD>
                        <Badge tone={stats.tone}>{stats.statusLabel}</Badge>
                      </TD>
                      <TD align="right" className="whitespace-nowrap font-medium">
                        {formatLkr(stats.revenue)}
                      </TD>
                      {showProfit ? (
                        <TD
                          align="right"
                          className={cn(
                            "whitespace-nowrap",
                            stats.gp < 0 ? "text-red-600" : "text-zinc-700",
                          )}
                        >
                          {stats.missingCost ? "Cost missing" : formatLkr(stats.gp)}
                        </TD>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </TBody>
          </Table>
        </div>
        {invoices.length > 20 && (
          <div className="border-t border-zinc-100 px-4 py-2.5 text-center">
            <Link
              prefetch={false}
              href="/sales"
              className="text-xs text-zinc-500 hover:underline"
            >
              + {invoices.length - 20} more invoices — view all in Sales
            </Link>
          </div>
        )}
      </Card>
    </Page>
  );
}

function StatCard({
  label,
  value,
  sub,
  highlight,
  negative,
  delta,
  invert,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
  negative?: boolean;
  delta?: PeriodDelta;
  /** For cost-like metrics (COGS, Expenses) where "up" is unfavorable. */
  invert?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            {label}
          </div>
          {delta ? <DeltaBadge delta={delta} invert={invert} /> : null}
        </div>
        <div
          className={cn(
            "mt-1 text-base font-semibold tabular-nums tracking-tight",
            negative ? "text-red-600" : highlight ? "text-zinc-950" : "text-zinc-700",
          )}
        >
          {value}
        </div>
        {sub && <div className="mt-0.5 text-[11px] text-zinc-400">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function DeltaBadge({ delta, invert }: { delta: PeriodDelta; invert?: boolean }) {
  if (delta.direction === "flat" && delta.pct === null) {
    return <span className="text-[10px] text-zinc-400">—</span>;
  }

  const favorable =
    delta.direction === "flat"
      ? null
      : invert
        ? delta.direction === "down"
        : delta.direction === "up";

  const colorClass =
    favorable === null
      ? "text-zinc-400"
      : favorable
        ? "text-emerald-600"
        : "text-rose-600";

  const Icon =
    delta.direction === "up" ? ArrowUp : delta.direction === "down" ? ArrowDown : Minus;

  return (
    <span className={cn("flex items-center gap-0.5 text-[10px] font-medium", colorClass)}>
      <Icon className="h-3 w-3" />
      {delta.pct !== null ? formatPct(Math.abs(delta.pct)) : "new"}
    </span>
  );
}
