import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { roleAllows } from "@/lib/permissions";
import { effectiveUnitCost } from "@/lib/costing";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { EditSkuForm } from "./EditSkuForm";
import { StockInHistory } from "./StockInHistory";

export const dynamic = "force-dynamic";

export default async function EditSkuPage({
  params,
}: {
  params: Promise<{ sku: string }>;
}) {
  const actor = await requireCapability("catalogWrite");
  const showCost = roleAllows(actor.role, "profit");
  const { sku } = await params;
  const decodedSku = decodeURIComponent(sku);
  const variant = await prisma.variant.findFirst({
    where: { sku: decodedSku },
    include: { product: true },
  });

  if (!variant || !variant.active) notFound();

  const stockIns = showCost
    ? await prisma.stockIn.findMany({
        where: { variantId: variant.id },
        orderBy: { receivedDate: "desc" },
        include: { supplierRecord: true },
      })
    : [];
  const latestStockIn = stockIns[0] ?? null;
  const [productList, supplierList] = await Promise.all([
    prisma.product.findMany({ select: { brand: true, category: true } }),
    showCost
      ? prisma.supplier.findMany({
          where: { active: true },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
  ]);
  const brands = Array.from(
    new Set([
      ...productList.map((product) => product.brand),
      variant.product.brand,
    ]),
  ).sort();
  const categories = Array.from(
    new Set([
      ...productList.map((product) => product.category),
      variant.product.category,
    ]),
  ).sort();

  const effectiveCost = latestStockIn
    ? effectiveUnitCost({
        qty: latestStockIn.qty,
        unitCost: latestStockIn.unitCost,
        extraCost: latestStockIn.extraCost ?? null,
      })
    : 0;

  return (
    <Page className="space-y-5">
      <PageHeader>
        <div>
          <PageTitle>Edit SKU</PageTitle>
          <PageDescription>
            {showCost ? "Update catalog details, the sell price, and cost." : "Photos, sizes, status, and the sell price."}
          </PageDescription>
        </div>
        <PageActions>
          {showCost ? (
            <Button asChild variant="outline" size="sm">
              <Link prefetch={false} href="/inventory/stock-ins">Stock-in history</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/inventory">Back</Link>
          </Button>
        </PageActions>
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>{variant.sku}</CardTitle>
        </CardHeader>
        <CardContent>
          <EditSkuForm
            variant={{
              sku: variant.sku,
              sizeLabel: variant.sizeLabel,
              color: variant.color,
              targetPrice: variant.targetPrice,
              imageUrl: variant.imageUrl,
              reorderPoint: variant.reorderPoint,
              product: {
                brand: variant.product.brand,
                category: variant.product.category,
                modelName: variant.product.modelName,
                status: variant.product.status,
              },
            }}
            brands={brands}
            categories={categories}
            effectiveCost={showCost ? effectiveCost : 0}
            showCost={showCost}
            latestStockIn={
              showCost && latestStockIn
                ? {
                    id: latestStockIn.id,
                    unitCost: latestStockIn.unitCost,
                    extraCost: latestStockIn.extraCost,
                  }
                : null
            }
          />
        </CardContent>
      </Card>

      {showCost ? (
        <StockInHistory sku={variant.sku} stockIns={stockIns} suppliers={supplierList} />
      ) : null}
    </Page>
  );
}
