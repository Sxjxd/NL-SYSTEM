import type { InventoryRow } from "@/lib/inventory";
import type { InventoryMode } from "@/lib/permissions";

export type CatalogVariant = {
  sku: string;
  size: string;
  color: string | null;
  price: number | null;
  available: number;
};

export type CatalogProduct = {
  id: string;
  brand: string;
  name: string;
  category: string;
  status: string;
  variants: CatalogVariant[];
};

type Row = InventoryRow & { unitCost?: number; stockValue?: number; margin?: number };

export function projectInventory(rows: Row[], mode: InventoryMode) {
  return rows.map((row) => {
    const available = Math.max(0, row.onHand - row.reserved);
    const shared = {
      sku: row.sku,
      brand: row.brand,
      category: row.category,
      modelName: row.modelName,
      sizeLabel: row.sizeLabel,
      color: row.color,
      imageUrl: row.imageUrl,
      active: row.active,
      productId: row.productId,
      catalogStatus: row.catalogStatus,
      reorderPoint: row.reorderPoint,
      onHand: row.onHand,
      reserved: row.reserved,
      available,
      currentStock: row.currentStock,
    };
    if (mode === "floor") {
      return { ...shared, targetPrice: row.targetPrice };
    }
    if (mode === "shop" || mode === "catalog") {
      return {
        ...shared,
        targetPrice: row.targetPrice,
        soldQty: row.soldQty,
        hasHistory: mode === "catalog" ? row.hasHistory : undefined,
      };
    }
    return {
      ...shared,
      targetPrice: row.targetPrice,
      soldQty: row.soldQty,
      unitCost: row.unitCost,
      stockValue: row.stockValue,
      hasHistory: row.hasHistory,
    };
  });
}

type ReportLike = {
  showProfit: boolean;
  current: Record<string, unknown>;
  prior: Record<string, unknown>;
  outstanding: number;
  preOrderDeposits: number;
  preOrderDue: number;
  openRows: { invoiceNo: string; customer: string; balance: number }[];
  supplierOwed?: number | null;
  stockValue?: number | null;
  lowStock: { sku: string; label: string; onHand: number; incoming?: number; reorderPoint?: number; unitCost?: number; value?: number }[];
  deadStock: { sku: string; label: string; onHand: number; incoming?: number; reorderPoint?: number; unitCost?: number; value?: number }[];
};

const PROFIT_KEYS = new Set([
  "cogs",
  "grossProfit",
  "netProfit",
  "margin",
  "expenses",
  "expenseCategories",
  "unitCost",
  "unitCostAtSale",
  "stockValue",
  "supplierOwed",
  "owedToSuppliers",
  "value",
  "missingCostUnits",
]);

function stripProfit(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripProfit);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (PROFIT_KEYS.has(key)) continue;
    out[key] = stripProfit(item);
  }
  return out;
}

export function toClientReport<T extends ReportLike>(report: T) {
  if (report.showProfit) return report;
  const current = stripProfit(report.current) as Record<string, unknown>;
  const prior = stripProfit(report.prior) as Record<string, unknown>;
  return {
    showProfit: false,
    current,
    prior,
    outstanding: report.outstanding,
    preOrderDeposits: report.preOrderDeposits,
    preOrderDue: report.preOrderDue,
    openRows: report.openRows,
    lowStock: report.lowStock.map((row) => ({
      sku: row.sku,
      label: row.label,
      onHand: row.onHand,
      incoming: row.incoming ?? 0,
      reorderPoint: row.reorderPoint ?? 0,
    })),
    deadStock: report.deadStock.map((row) => ({
      sku: row.sku,
      label: row.label,
      onHand: row.onHand,
      incoming: row.incoming ?? 0,
      reorderPoint: row.reorderPoint ?? 0,
    })),
  };
}

export function toCatalogProduct(product: {
  id: string;
  brand: string;
  modelName?: string;
  name?: string;
  category: string;
  status: string;
  variants: {
    sku: string;
    sizeLabel?: string;
    size?: string;
    color: string | null;
    targetPrice?: number | null;
    price?: number | null;
    available: number;
    unitCost?: number;
  }[];
}): CatalogProduct {
  return {
    id: product.id,
    brand: product.brand,
    name: product.name ?? product.modelName ?? "",
    category: product.category,
    status: product.status,
    variants: product.variants.map((variant) => ({
      sku: variant.sku,
      size: variant.size ?? variant.sizeLabel ?? "",
      color: variant.color,
      price: variant.price ?? variant.targetPrice ?? null,
      available: variant.available,
    })),
  };
}

export function pageResult<T>(rows: T[], limit: number, offset: number) {
  const more = rows.length > limit;
  return {
    data: rows.slice(0, limit),
    page: { limit, offset, next: more ? offset + limit : null },
  };
}

export function parsePage(searchParams: URLSearchParams) {
  const limitRaw = searchParams.get("limit");
  const offsetRaw = searchParams.get("offset");
  const limit =
    limitRaw == null || !/^\d+$/.test(limitRaw) ? 50 : Math.min(100, Math.max(1, Number(limitRaw)));
  const offset = offsetRaw == null || !/^\d+$/.test(offsetRaw) ? 0 : Math.max(0, Number(offsetRaw));
  return { limit, offset };
}
