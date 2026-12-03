import { prisma } from "@/lib/prisma";
import { currentActor } from "@/lib/actor";
import { requireCapability } from "@/lib/access";
import { canVisit, inventoryMode } from "@/lib/permissions";
import { formatLkr } from "@/lib/format";
import { computeInventoryRows } from "@/lib/inventory";
import { variantStockInclude } from "@/lib/inventory-queries";
import { projectInventory } from "@/lib/redact";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import Link from "next/link";
import { InventoryTable } from "./InventoryTable";
import { AvailabilityList, type FloorCard } from "./AvailabilityList";

export const dynamic = "force-dynamic";

const headerLinks = [
  ["/reports", "Reports"],
  ["/inventory/stock-ins", "Stock-in history"],
  ["/inventory/suppliers", "Suppliers"],
  ["/inventory/adjust", "Adjust stock"],
  ["/inventory/new", "Add SKU"],
  ["/inventory/purchase-orders", "Purchase orders"],
  ["/inventory/receive", "Receive purchase"],
] as const;

export default async function InventoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ show?: string; status?: string }>;
}) {
  const actor = await requireCapability("stockRead");
  const mode = inventoryMode(actor.role);
  const sp = (await searchParams) ?? {};
  const showArchived = mode !== "floor" && sp.show === "archived";
  const status = sp.status === "DRAFT" || sp.status === "ACTIVE" ? sp.status : "all";
  const variants = await prisma.variant.findMany({
    where: showArchived ? undefined : { active: true },
    include: variantStockInclude,
  });
  const rows = computeInventoryRows(variants).filter((row) => status === "all" || row.catalogStatus === status);
  const projected = projectInventory(rows, mode);
  const totalStock = rows.reduce((sum, row) => sum + Math.max(0, row.onHand), 0);
  const reservedUnits = rows.reduce((sum, row) => sum + row.reserved, 0);
  const reorderCount = rows.filter((row) => row.active && row.currentStock <= row.reorderPoint).length;
  const totalValuation = mode === "owner" ? rows.reduce((sum, row) => sum + row.stockValue, 0) : 0;

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Inventory</PageTitle>
          <PageDescription>
            {mode === "floor"
              ? "What is on the shelf, and the selling price."
              : `Draft is hidden on the future storefront. The shop can still sell it.`}
          </PageDescription>
        </div>
        <PageActions>
          {headerLinks
            .filter(([href]) => canVisit(actor.role, href))
            .map(([href, label]) => (
              <Button key={href} asChild variant={href.endsWith("/receive") ? "primary" : "outline"} size="sm">
                <Link prefetch={false} href={href}>
                  {label}
                </Link>
              </Button>
            ))}
          {mode === "floor" ? null : (
            <Button asChild variant="outline" size="sm">
              <Link prefetch={false} href={showArchived ? "/inventory" : "/inventory?show=archived"}>
                {showArchived ? "Active only" : "Show archived"}
              </Link>
            </Button>
          )}
        </PageActions>
      </PageHeader>

      {mode === "floor" ? null : (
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
      )}

      {mode === "floor" ? (
        <AvailabilityList rows={projected as FloorCard[]} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {showArchived ? "All SKUs" : "Active SKUs"}
              <span className="ml-2 text-xs font-normal text-zinc-500">
                {rows.length} SKU{rows.length === 1 ? "" : "s"} · {totalStock} on hand
                {reservedUnits > 0 ? ` · ${reservedUnits} reserved` : ""}
                {reorderCount > 0 ? ` · ${reorderCount} need reorder` : ""}
                {mode === "owner" ? ` · ${formatLkr(totalValuation)} on hand` : ""}
              </span>
            </CardTitle>
          </CardHeader>
          <InventoryTable rows={projected} showArchived={showArchived} mode={mode} />
        </Card>
      )}
    </Page>
  );
}
