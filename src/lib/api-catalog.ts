import { prismaBase } from "@/lib/prisma";
import { stockPosition } from "@/lib/stock-ledger";
import { toCatalogProduct } from "@/lib/redact";

const variantSelect = {
  sku: true,
  sizeLabel: true,
  color: true,
  targetPrice: true,
  movements: { select: { qtyDelta: true, reservedDelta: true } },
} as const;

export async function loadCatalogPage(businessId: string, limit: number, offset: number) {
  const rows = await prismaBase.product.findMany({
    where: { businessId, status: "ACTIVE", active: true },
    orderBy: { modelName: "asc" },
    skip: offset,
    take: limit + 1,
    include: { variants: { where: { active: true }, select: variantSelect } },
  });
  return rows.map(toPublicProduct);
}

export async function loadCatalogProduct(businessId: string, id: string) {
  const product = await prismaBase.product.findFirst({
    where: { id, businessId, status: "ACTIVE", active: true },
    include: { variants: { where: { active: true }, select: variantSelect } },
  });
  return product ? toPublicProduct(product) : null;
}

function toPublicProduct(product: {
  id: string;
  brand: string;
  modelName: string;
  category: string;
  status: string;
  variants: {
    sku: string;
    sizeLabel: string;
    color: string | null;
    targetPrice: number | null;
    movements: { qtyDelta: number; reservedDelta: number }[];
  }[];
}) {
  return toCatalogProduct({
    id: product.id,
    brand: product.brand,
    modelName: product.modelName,
    category: product.category,
    status: product.status,
    variants: product.variants.map((variant) => ({
      sku: variant.sku,
      sizeLabel: variant.sizeLabel,
      color: variant.color,
      targetPrice: variant.targetPrice,
      available: Math.max(0, stockPosition(variant.movements).available),
    })),
  });
}
