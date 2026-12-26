import Link from "next/link";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { formatLkr } from "@/lib/format";
import { invoiceStatsFromRecord } from "@/lib/invoice-queries";
import { customerContact } from "@/lib/customer-identity";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { Table, TBody, TD, TH, THead } from "@/components/ui/table";

export const dynamic = "force-dynamic";

function buildCustomerStats(
  customers: Awaited<ReturnType<typeof loadCustomers>>,
  q: string,
) {
  const normalized = q.trim().toLowerCase();
  return customers
    .map((customer) => {
      let lifetimeRevenue = 0;
      let outstanding = 0;
      let invoiceCount = 0;

      for (const invoice of customer.invoices) {
        if (invoice.status === "CANCELLED") continue;
        const stats = invoiceStatsFromRecord(invoice);
        lifetimeRevenue += stats.revenue;
        invoiceCount += 1;
        if (invoice.status === "ISSUED" && stats.balance > 0) {
          outstanding += stats.balance;
        }
      }

      return {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        instagramHandle: customer.instagramHandle,
        invoiceCount,
        lifetimeRevenue,
        outstanding,
      };
    })
    .filter((row) => {
      if (!normalized) return true;
      const haystack = [row.name, row.phone ?? "", row.instagramHandle ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    })
    .sort((a, b) => b.lifetimeRevenue - a.lifetimeRevenue || a.name.localeCompare(b.name));
}

async function loadCustomers() {
  return prisma.customer.findMany({
    include: {
      invoices: {
        include: { items: true, payments: true, returnRecords: { include: { items: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  await requireCapability("customers");
  const sp = (await searchParams) ?? {};
  const q = sp.q ?? "";
  const customers = await loadCustomers();
  const rows = buildCustomerStats(customers, q);
  const totalOutstanding = rows.reduce((sum, row) => sum + row.outstanding, 0);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Customers</PageTitle>
          <PageDescription>
            {rows.length} customer{rows.length === 1 ? "" : "s"} •{" "}
            {formatLkr(totalOutstanding)} outstanding
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/sales">Sales</Link>
          </Button>
        </PageActions>
      </PageHeader>

      <Card>
        <CardHeader className="flex-col items-stretch sm:flex-row sm:items-center">
          <CardTitle>Customer list</CardTitle>
          <form className="flex w-full min-w-0 gap-2 sm:w-auto">
            <Input
              name="q"
              defaultValue={q}
              placeholder="Search name, phone, or Instagram"
              className="min-w-0 flex-1 sm:w-72 sm:flex-none"
            />
            <Button type="submit" size="sm">
              Search
            </Button>
          </form>
        </CardHeader>
        <div className="divide-y divide-zinc-100 md:hidden">
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-zinc-500">
              {customers.length === 0
                ? "No customers yet. They are created when you record a sale."
                : "No customers match your search."}
            </p>
          ) : (
            rows.map((row) => (
              <Link
                key={row.id}
                prefetch={false}
                href={`/customers/${row.id}`}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-zinc-950">{row.name}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    {customerContact(row) || row.phone || "No contact saved"}
                  </span>
                  <span className="mt-1 block text-xs text-zinc-500">
                    {row.invoiceCount} invoice{row.invoiceCount === 1 ? "" : "s"} · {formatLkr(row.lifetimeRevenue)}
                  </span>
                </span>
                {row.outstanding > 0 ? (
                  <Badge tone="warning">{formatLkr(row.outstanding)}</Badge>
                ) : (
                  <span className="text-xs text-zinc-400">Settled</span>
                )}
              </Link>
            ))
          )}
        </div>
        <div className="hidden overflow-auto md:block">
          <Table>
            <THead>
              <tr>
                <TH>Customer</TH>
                <TH>Phone</TH>
                <TH>Instagram</TH>
                <TH align="right">Invoices</TH>
                <TH align="right">Lifetime spend</TH>
                <TH align="right">Outstanding</TH>
              </tr>
            </THead>
            <TBody>
              {rows.length === 0 ? (
                <tr>
                  <TD className="py-6 text-zinc-500" colSpan={6}>
                    {customers.length === 0
                      ? "No customers yet. They are created when you record a sale."
                      : "No customers match your search."}
                  </TD>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-zinc-50">
                    <TD className="font-medium">
                      <Link prefetch={false}
                        href={`/customers/${row.id}`}
                        className="text-zinc-950 hover:underline"
                      >
                        {row.name}
                      </Link>
                      {customerContact(row) ? (
                        <div className="text-xs text-zinc-500">{customerContact(row)}</div>
                      ) : null}
                    </TD>
                    <TD className="text-zinc-600">{row.phone ?? "—"}</TD>
                    <TD className="text-zinc-600">{row.instagramHandle ?? "—"}</TD>
                    <TD align="right">{row.invoiceCount}</TD>
                    <TD align="right">{formatLkr(row.lifetimeRevenue)}</TD>
                    <TD align="right">
                      {row.outstanding > 0 ? (
                        <Badge tone="warning">{formatLkr(row.outstanding)}</Badge>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </TD>
                  </tr>
                ))
              )}
            </TBody>
          </Table>
        </div>
      </Card>
    </Page>
  );
}
