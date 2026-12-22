import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { canViewProfit } from "@/lib/permissions";
import { formatLkr, formatPct } from "@/lib/format";
import { customerContact } from "@/lib/customer-identity";
import { stockPosition } from "@/lib/stock-ledger";
import { invoiceStatsFromRecord, salesLedgerInclude } from "@/lib/invoice-queries";
import { variantStockInclude } from "@/lib/inventory-queries";
import { colomboDay } from "@/lib/periods";
import {
  buildSalesInvoiceWhere,
  filterInvoicesByDerivedStatus,
  paginateInvoices,
  parseSalesFilters,
} from "@/lib/sales-filters";
import { NewSaleForm } from "./NewSaleForm";
import { SalesLedgerFilters, salesFilterQuery } from "./SalesLedgerFilters";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Table, TBody, THead, TD, TH } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Page,
  PageActions,
  PageDescription,
  PageHeader,
  PageTitle,
} from "@/components/ui/page";
import { InvoiceRowActions } from "./InvoiceRowActions";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

const pageSize = 50;

function availableStock(variant: {
  movements?: { qtyDelta: number; reservedDelta: number }[];
  stockIns: { qty: number }[];
  adjustments: { qtyDelta: number }[];
  invoiceItems: { qty: number; invoice: { status: string } }[];
}) {
  if (variant.movements) return stockPosition(variant.movements).onHand;
  const received = variant.stockIns.reduce((sum, s) => sum + s.qty, 0);
  const adjusted = variant.adjustments.reduce((sum, a) => sum + a.qtyDelta, 0);
  const sold = variant.invoiceItems.reduce(
    (sum, item) => sum + (item.invoice.status === "ISSUED" ? item.qty : 0),
    0,
  );
  return received + adjusted - sold;
}

export default async function SalesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requireCapability("sales");
  const showProfit = canViewProfit(actor.role);
  const sp = (await searchParams) ?? {};
  const filters = parseSalesFilters(sp);
  const invoiceWhere = buildSalesInvoiceWhere(filters);
  const usesDerivedStatus =
    filters.status === "paid" ||
    filters.status === "pending" ||
    filters.status === "RETURNED";

  const [variants, customers, products] = await Promise.all([
    prisma.variant.findMany({
      where: { active: true },
      include: variantStockInclude,
      orderBy: { sku: "asc" },
    }),
    prisma.customer.findMany({
      select: { id: true, name: true, phone: true, instagramHandle: true, address: true },
      orderBy: { name: "asc" },
    }),
    prisma.product.findMany({
      select: { brand: true, category: true },
      distinct: ["brand", "category"],
      orderBy: [{ brand: "asc" }, { category: "asc" }],
    }),
  ]);

  const brands = [...new Set(products.map((p) => p.brand))].sort();
  const categories = [...new Set(products.map((p) => p.category))].sort();

  let invoices: Awaited<
    ReturnType<typeof prisma.invoice.findMany<{ include: typeof salesLedgerInclude }>>
  >;
  let invoiceCount: number;
  let page = filters.page;
  let totalPages: number;

  if (usesDerivedStatus) {
    const allInvoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: salesLedgerInclude,
      orderBy: { issuedDate: "desc" },
    });
    const filtered = filterInvoicesByDerivedStatus(allInvoices, filters.status);
    const paginated = paginateInvoices(filtered, filters.page, pageSize);
    invoices = paginated.items;
    invoiceCount = paginated.total;
    page = paginated.page;
    totalPages = paginated.totalPages;
  } else {
    [invoices, invoiceCount] = await Promise.all([
      prisma.invoice.findMany({
        where: invoiceWhere,
        include: salesLedgerInclude,
        orderBy: { issuedDate: "desc" },
        skip: (filters.page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.invoice.count({ where: invoiceWhere }),
    ]);
    totalPages = Math.max(1, Math.ceil(invoiceCount / pageSize));
    page = filters.page;
  }

  // Quick summary across the current filtered set
  let totalRevenue = 0;
  let totalOutstanding = 0;
  let outstandingCount = 0;
  for (const inv of invoices) {
    const s = invoiceStatsFromRecord(inv);
    totalRevenue += s.revenue;
    if (s.balance > 0) { totalOutstanding += s.balance; outstandingCount += 1; }
  }

  const allSaleSkus = variants.map((variant) => ({
    sku: variant.sku,
    label: `${variant.sku} — ${variant.product.brand} / ${variant.product.modelName} / ${variant.sizeLabel}${variant.color ? ` / ${variant.color}` : ""}`,
    targetPrice: variant.targetPrice,
    stock: availableStock(variant),
    imageUrl: variant.imageUrl,
  }));
  const saleSkus = allSaleSkus.filter((sku) => sku.stock > 0);

  const filterValues = {
    q: filters.q,
    from: filters.from,
    to: filters.to,
    status: filters.status,
    customer: filters.customer,
    payMethod: filters.payMethod,
    brand: filters.brand,
    category: filters.category,
  };

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Sales</PageTitle>
          <PageDescription>
            Record sales, collect payments, and manage invoices.
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/customers">Customers</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/dashboard">Dashboard</Link>
          </Button>
        </PageActions>
      </PageHeader>

      <NewSaleForm skus={saleSkus} allSkus={allSaleSkus} customers={customers} />

      <Card>
        {/* Card title + summary stats */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3">
          <div className="text-sm font-semibold tracking-[-0.01em] text-zinc-950">
            Invoices
            {invoiceCount > 0 && (
              <span className="ml-2 text-xs font-normal text-zinc-500">
                {invoiceCount.toLocaleString()} total
              </span>
            )}
          </div>
          {invoices.length > 0 && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500">
              <span>
                Revenue{" "}
                <span className="font-semibold text-zinc-800">
                  {formatLkr(totalRevenue)}
                </span>{" "}
                <span className="text-zinc-400">(this page)</span>
              </span>
              {totalOutstanding > 0 && (
                <span>
                  Outstanding{" "}
                  <span className="font-semibold text-amber-700">
                    {formatLkr(totalOutstanding)}
                  </span>{" "}
                  <span className="text-zinc-400">
                    ({outstandingCount} invoice{outstandingCount !== 1 ? "s" : ""})
                  </span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Filter panel */}
        <SalesLedgerFilters
          values={filterValues}
          customers={customers.map((c) => ({ name: c.name }))}
          brands={brands}
          categories={categories}
        />

        <div className="divide-y divide-zinc-100 md:hidden">
          {invoices.length === 0 ? (
            <p className="px-4 py-10 text-sm text-zinc-400">No invoices match these filters.</p>
          ) : (
            invoices.map((inv) => {
              const stats = invoiceStatsFromRecord(inv);
              const slug = encodeURIComponent(inv.invoiceNo.replace("#", ""));
              return (
                <Link
                  key={inv.id}
                  prefetch={false}
                  href={`/sales/${slug}`}
                  className={cn(
                    "flex items-start justify-between gap-3 px-4 py-3",
                    inv.status === "CANCELLED" ? "opacity-50" : "",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold text-zinc-900">{inv.invoiceNo}</span>
                    <span className="block truncate text-xs text-zinc-500">
                      {inv.customer?.name ?? "No customer"} · {colomboDay(inv.issuedDate)}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1">
                      <Badge tone={stats.tone}>{stats.statusLabel}</Badge>
                      {inv.isPreOrder ? <Badge tone="info">Pre-order</Badge> : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm tabular-nums">
                    <span className="block font-medium">{formatLkr(stats.revenue)}</span>
                    {stats.balance > 0 ? (
                      <span className="block text-xs font-medium text-amber-700">
                        {formatLkr(stats.balance)} due
                      </span>
                    ) : null}
                  </span>
                </Link>
              );
            })
          )}
        </div>

        {/* Table */}
        <div className="hidden overflow-auto md:block">
          <Table>
            <THead>
              <tr>
                <TH>Date</TH>
                <TH>Invoice</TH>
                <TH>Customer</TH>
                <TH>Items</TH>
                <TH>Status</TH>
                <TH align="right">Total</TH>
                <TH align="right">Paid</TH>
                <TH align="right">Refunded</TH>
                <TH align="right">Balance</TH>
                {showProfit ? <TH align="right">GP</TH> : null}
                <TH align="right" />
              </tr>
            </THead>
            <TBody>
              {invoices.length === 0 ? (
                <tr>
                  <TD className="py-10 text-zinc-400" colSpan={11}>
                    No invoices match these filters.
                  </TD>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const stats = invoiceStatsFromRecord(inv);
                  const itemsLabel = inv.items
                    .slice(0, 2)
                    .map(
                      (it) =>
                        `${it.variant.product.modelName} / ${it.variant.sizeLabel}${it.variant.color ? ` / ${it.variant.color}` : ""}`,
                    )
                    .join(", ");
                  const more =
                    inv.items.length > 2
                      ? ` +${inv.items.length - 2} more`
                      : "";

                  const slug = encodeURIComponent(inv.invoiceNo.replace("#", ""));

                  const rowClass = cn(
                    "transition-colors",
                    inv.status === "CANCELLED"
                      ? "opacity-50 hover:opacity-70"
                      : stats.balance > 0
                        ? "bg-amber-50/40 hover:bg-amber-50/70"
                        : stats.balance < 0
                          ? "bg-rose-50/40 hover:bg-rose-50/70"
                          : "hover:bg-zinc-50",
                  );

                  return (
                    <tr key={inv.id} className={rowClass}>
                      <TD className="whitespace-nowrap text-zinc-500 text-xs">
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
                      <TD className="max-w-[160px] truncate">
                        {inv.customer?.name ? (
                          <Link
                            prefetch={false}
                            href={`/customers/${inv.customer.id}`}
                            className="text-zinc-800 hover:underline"
                          >
                            <span className="block truncate">{inv.customer.name}</span>
                            {customerContact(inv.customer) ? (
                              <span className="block truncate text-xs text-zinc-500">
                                {customerContact(inv.customer)}
                              </span>
                            ) : null}
                          </Link>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </TD>
                      <TD className="max-w-[240px] truncate text-xs text-zinc-500">
                        {itemsLabel}
                        {more ? (
                          <span className="ml-1 text-zinc-400">{more}</span>
                        ) : null}
                      </TD>
                      <TD>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone={stats.tone}>{stats.statusLabel}</Badge>
                          {inv.isPreOrder ? (
                            <Badge tone="info" className="whitespace-nowrap">Pre-order</Badge>
                          ) : null}
                        </div>
                      </TD>
                      <TD align="right" className="whitespace-nowrap font-medium">
                        {formatLkr(stats.revenue)}
                      </TD>
                      <TD align="right" className="whitespace-nowrap text-zinc-600">
                        {formatLkr(stats.paid)}
                      </TD>
                      <TD align="right" className="whitespace-nowrap text-zinc-600">
                        {stats.refunded > 0 ? (
                          formatLkr(stats.refunded)
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </TD>
                      <TD align="right" className="whitespace-nowrap">
                        {stats.balance > 0 ? (
                          <span className="font-medium text-amber-700">
                            {formatLkr(stats.balance)}
                          </span>
                        ) : stats.balance < 0 ? (
                          <span className="font-medium text-rose-700">
                            Refund due {formatLkr(Math.abs(stats.balance))}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </TD>
                      {showProfit ? (
                        <TD align="right" className="whitespace-nowrap">
                          {stats.missingCost ? (
                            <div className="text-xs font-medium text-amber-800">Cost missing</div>
                          ) : (
                            <>
                              <div className="font-medium">{formatLkr(stats.gp)}</div>
                              <div className="text-[11px] text-zinc-400">
                                {formatPct(stats.margin)}
                              </div>
                            </>
                          )}
                        </TD>
                      ) : null}
                      <TD align="right">
                        <InvoiceRowActions
                          invoiceNo={inv.invoiceNo}
                          slug={slug}
                          cancelled={inv.status === "CANCELLED"}
                          collected={
                            stats.paid > stats.refunded
                              ? formatLkr(stats.paid - stats.refunded)
                              : null
                          }
                        />
                      </TD>
                    </tr>
                  );
                })
              )}
            </TBody>
          </Table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-3">
          <p className="text-xs text-zinc-500">
            Page{" "}
            <span className="font-medium text-zinc-800">{page}</span>
            {" "}of{" "}
            <span className="font-medium text-zinc-800">{totalPages}</span>
            {" · "}
            {invoiceCount.toLocaleString()} invoice
            {invoiceCount !== 1 ? "s" : ""}
          </p>
          <div className="flex gap-1.5">
            <Button
              asChild
              variant="outline"
              size="sm"
              className={cn(page <= 1 && "pointer-events-none opacity-40")}
            >
              <Link
                prefetch={false}
                href={`/sales?${salesFilterQuery({
                  ...filterValues,
                  page: String(Math.max(1, page - 1)),
                })}`}
              >
                ← Previous
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className={cn(page >= totalPages && "pointer-events-none opacity-40")}
            >
              <Link
                prefetch={false}
                href={`/sales?${salesFilterQuery({
                  ...filterValues,
                  page: String(Math.min(totalPages, page + 1)),
                })}`}
              >
                Next →
              </Link>
            </Button>
          </div>
        </div>
      </Card>
    </Page>
  );
}
