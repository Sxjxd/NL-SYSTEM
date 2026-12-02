import Link from "next/link";
import { formatLkr, formatLkrCompact } from "@/lib/format";
import { colomboDay, resolvePeriod } from "@/lib/periods";
import { loadSalesReport } from "@/lib/sales-report-data";
import { Page } from "@/components/ui/page";
import { ReportHeader } from "./ReportHeader";
import { SalesDashboard } from "./SalesDashboard";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string; start?: string; end?: string; view?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const period = resolvePeriod({ preset: sp.period, now: new Date(), start: sp.start, end: sp.end });
  const report = await loadSalesReport(period);
  const view = sp.view === "details" ? "details" : "overview";
  const query = new URLSearchParams({ period: period.preset });
  if (period.preset === "custom") {
    query.set("start", colomboDay(period.start));
    query.set("end", colomboDay(new Date(period.end.getTime() - 1)));
  }
  const overviewHref = `/reports?${query.toString()}`;
  const detailsHref = `/reports?${query.toString()}&view=details`;
  const csvHref = `/api/reports/sales?${query.toString()}`;
  const startDay = colomboDay(period.start);
  const endDay = colomboDay(new Date(period.end.getTime() - 1));

  return (
    <Page className="space-y-3">
      <ReportHeader
        preset={period.preset}
        startDay={startDay}
        endDay={endDay}
        csvHref={csvHref}
        view={view}
        overviewHref={overviewHref}
        detailsHref={detailsHref}
      />
      {view === "details" ? (
        <Details report={report} />
      ) : (
        <SalesDashboard
          showProfit={report.showProfit}
          current={report.current}
          prior={report.prior}
          outstanding={report.outstanding}
          preOrderDeposits={report.preOrderDeposits}
          preOrderDue={report.preOrderDue}
          supplierOwed={report.supplierOwed}
          stockValue={report.stockValue}
          openRows={report.openRows}
          lowStock={report.lowStock}
          deadStock={report.deadStock}
          detailsHref={detailsHref}
        />
      )}
    </Page>
  );
}

function Details({
  report,
}: {
  report: Awaited<ReturnType<typeof loadSalesReport>>;
}) {
  const missing = report.current.products.filter((row) => row.missingCostUnits > 0);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <DetailList
        title="Still to collect"
        empty="No open balance."
        rows={report.openRows.map((row) => ({
          key: row.invoiceNo,
          label: `${row.invoiceNo}${row.customer ? ` · ${row.customer}` : ""}`,
          value: formatLkr(row.balance),
          href: `/sales/${encodeURIComponent(row.invoiceNo.replace("#", ""))}`,
        }))}
      />
      <DetailList
        title="Low stock after incoming orders"
        empty="Nothing is at the reorder point once open purchase orders are counted."
        rows={report.lowStock.map((row) => ({
          key: row.sku,
          label: row.label,
          value: `${row.onHand} on hand · ${row.incoming} coming`,
          href: "/inventory",
        }))}
      />
      <DetailList
        title="Dead stock"
        empty="Everything on the shelf sold at least once in this period."
        rows={report.deadStock.map((row) => ({
          key: row.sku,
          label: row.label,
          value: report.showProfit ? formatLkrCompact(row.value) : `${row.onHand} on hand`,
          href: "/inventory",
        }))}
      />
      <DetailList
        title="Missing cost"
        empty="Every sold unit in this period has a cost."
        rows={missing.map((row) => ({
          key: row.key,
          label: row.label,
          value: `${row.missingCostUnits} units`,
        }))}
      />
      <DetailList
        title="Expenses"
        empty="No expenses in this period."
        rows={report.current.expenseCategories.map((row) => ({
          key: row.category,
          label: row.category,
          value: formatLkr(row.amount),
          href: "/expenses",
        }))}
      />
      <DetailList
        title="All products"
        empty="No sales in this period."
        rows={report.current.products.map((row) => ({
          key: row.key,
          label: row.label,
          value: formatLkr(row.revenue),
        }))}
      />
    </div>
  );
}

function DetailList({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: { key: string; label: string; value: string; href?: string }[];
}) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
      <h2 className="text-sm font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-zinc-100">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
              {row.href ? (
                <Link href={row.href} className="truncate hover:underline">
                  {row.label}
                </Link>
              ) : (
                <span className="truncate">{row.label}</span>
              )}
              <span className="shrink-0 tabular-nums text-zinc-600">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
