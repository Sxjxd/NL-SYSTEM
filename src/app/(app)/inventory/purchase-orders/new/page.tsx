import Link from "next/link";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { openReservationsFromMovements } from "@/lib/stock-ledger";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { NewPurchaseOrderForm } from "./NewPurchaseOrderForm";

export const dynamic = "force-dynamic";

export default async function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams?: Promise<{ from?: string }>;
}) {
  await requireCapability("purchases");
  const fromWaiting = (await searchParams)?.from === "waiting";
  const [suppliers, variants, movements] = await Promise.all([
    prisma.supplier.findMany({
      where: { active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.variant.findMany({
      where: { active: true },
      include: { product: { select: { brand: true, modelName: true } } },
      orderBy: { sku: "asc" },
    }),
    prisma.inventoryMovement.findMany({
      where: { invoiceItemId: { not: null } },
      select: { variantId: true, invoiceItemId: true, reservedDelta: true, occurredAt: true },
    }),
  ]);

  const waitingByVariant = new Map<string, number>();
  for (const reservation of openReservationsFromMovements(movements)) {
    const variantId = movements.find((row) => row.invoiceItemId === reservation.invoiceItemId)?.variantId;
    if (!variantId) continue;
    waitingByVariant.set(variantId, (waitingByVariant.get(variantId) ?? 0) + reservation.remaining);
  }

  const options = variants.map((variant) => ({
    id: variant.id,
    label: `${variant.product.brand} ${variant.product.modelName} · ${variant.sizeLabel}${variant.color ? ` · ${variant.color}` : ""}`,
    waiting: waitingByVariant.get(variant.id) ?? 0,
  }));
  const initialLines = fromWaiting
    ? options
        .filter((option) => option.waiting > 0)
        .map((option) => ({ variantId: option.id, qty: option.waiting, unitCost: 0 }))
    : [];

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>{fromWaiting ? "Order waiting stock" : "New purchase order"}</PageTitle>
          <PageDescription>
            {fromWaiting
              ? "Quantities start from what customers are already waiting for. Set the supplier cost before you place it."
              : "Draft it, or place it once the arrival date is known."}
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link href="/inventory/purchase-orders">Back</Link>
          </Button>
        </PageActions>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Order</CardTitle>
        </CardHeader>
        <CardContent>
          {suppliers.length === 0 || options.length === 0 ? (
            <p className="text-sm text-zinc-500">Add a supplier and a product before creating an order.</p>
          ) : (
            <NewPurchaseOrderForm suppliers={suppliers} variants={options} initialLines={initialLines} />
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
