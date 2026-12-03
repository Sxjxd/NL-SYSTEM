import { prisma } from "@/lib/prisma";
import { canViewProfit } from "@/lib/permissions";
import { roleAllows } from "@/lib/permissions";
import { currentMembershipRole } from "@/lib/sales-report-data";
import { formatLkr } from "@/lib/format";
import { computeInventoryRows } from "@/lib/inventory";
import { variantStockInclude } from "@/lib/inventory-queries";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import Link from "next/link";
import { InventoryTable } from "./InventoryTable";
import { setCatalogStatus } from "./actions";

export const dynamic = "force-dynamic";

async function loadVariants(showArchived: boolean) {
  return prisma.variant.findMany({
    where: showArchived ? undefined : { active: true },
    include: variantStockInclude,
  });
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ show?: string; status?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const showArchived = sp.show === "archived";
  const status = sp.status === "DRAFT" || sp.status === "ACTIVE" ? sp.status : "all";
  const role = await currentMembershipRole();
  const showCosts = canViewProfit(role);
  const canEditCatalog = roleAllows(role, "products");
  const variants = await loadVariants(showArchived);
  const rows = computeInventoryRows(variants).filter((row) => status === "all" || row.catalogStatus === status);

  const totalStock = rows.reduce((sum, r) => sum + Math.max(0, r.onHand), 0);
  const reservedUnits = rows.reduce((sum, r) => sum + r.reserved, 0);
  const reorderCount = rows.filter(
    (r) => r.active && r.currentStock <= r.reorderPoint,
  ).length;
  const totalValuation = rows.reduce((sum, r) => sum + r.stockValue, 0);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Inventory</PageTitle>
          <PageDescription>
            {rows.length} SKU{rows.length === 1 ? "" : "s"} • {totalStock} on hand
            {reservedUnits > 0 ? ` • ${reservedUnits} reserved for pre-orders` : ""}
            {reorderCount > 0 ? ` • ${reorderCount} need reorder` : ""}
            {showCosts ? ` • ${formatLkr(totalValuation)} on hand` : ""}
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/reports">Reports</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory/stock-ins">Stock-in history</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={showArchived ? "/inventory" : "/inventory?show=archived"}>
              {showArchived ? "Active only" : "Show archived"}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory/suppliers">Suppliers</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory/adjust">Adjust stock</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory/new">Add SKU</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory/purchase-orders">Purchase orders</Link>
          </Button>
          <Button asChild size="sm">
            <Link prefetch={false} href="/inventory/receive">Receive purchase</Link>
          </Button>
        </PageActions>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        {[
          ["all", "All"],
          ["ACTIVE", "Active"],
          ["DRAFT", "Draft"],
        ].map(([value, label]) => (
          <Link
            key={value}
            href={value === "all" ? "/inventory" : `/inventory?status=${value}`}
            className={
              status === value
                ? "rounded-full bg-zinc-950 px-3 py-1 text-sm text-white"
                : "rounded-full border border-zinc-200 bg-white px-3 py-1 text-sm"
            }
          >
            {label}
          </Link>
        ))}
      </div>
      {canEditCatalog ? <CatalogStatusForm rows={rows} /> : null}
      <Card>
        <CardHeader>
          <CardTitle>{showArchived ? "All SKUs" : "Active SKUs"}</CardTitle>
        </CardHeader>
        <InventoryTable rows={rows} showArchived={showArchived} hideCosts={!showCosts} />
      </Card>
    </Page>
  );
}

function CatalogStatusForm({
  rows,
}: {
  rows: { productId: string; brand: string; modelName: string; catalogStatus: string }[];
}) {
  const products = new Map<string, { brand: string; modelName: string; catalogStatus: string }>();
  for (const row of rows) {
    if (row.productId) products.set(row.productId, row);
  }
  if (products.size === 0) return null;
  return (
    <form action={setCatalogStatus} className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="text-sm font-semibold">Storefront status</div>
      <p className="mt-1 text-xs text-zinc-500">
        Active products can appear on the future storefront. Draft stays hidden there. Selling in this shop is unchanged.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...products.entries()].map(([id, product]) => (
          <label key={id} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1 text-sm">
            <input type="checkbox" name="productId" value={id} />
            {product.brand} {product.modelName}
            <span className="text-xs text-zinc-500">{product.catalogStatus === "DRAFT" ? "Draft" : "Active"}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button name="status" value="ACTIVE" className="h-9 rounded-lg bg-zinc-950 px-3 text-sm text-white">
          Mark active
        </button>
        <button name="status" value="DRAFT" className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm">
          Mark draft
        </button>
      </div>
    </form>
  );
}
