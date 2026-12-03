import { describe, expect, it } from "vitest";
import { pageResult, projectInventory, toCatalogProduct, toClientReport } from "@/lib/redact";
import type { InventoryRow } from "@/lib/inventory";

const row: InventoryRow = {
  sku: "DUNK-UK9",
  brand: "Nike",
  category: "Shoes",
  modelName: "Dunk",
  sizeLabel: "UK9",
  color: "White",
  active: true,
  unitCost: 18500,
  targetPrice: 32000,
  imageUrl: null,
  reorderPoint: 1,
  productId: "prod_1",
  catalogStatus: "ACTIVE",
  soldQty: 4,
  currentStock: 5,
  onHand: 5,
  reserved: 1,
  available: 4,
  hasHistory: true,
  stockValue: 92500,
};

describe("inventory projections", () => {
  it("omits cost from every role that is not the owner", () => {
    for (const mode of ["floor", "shop", "catalog"] as const) {
      const json = JSON.stringify(projectInventory([row], mode));
      expect(json).not.toContain("18500");
      expect(json).not.toContain("unitCost");
      expect(json).not.toContain("stockValue");
      expect(json).not.toContain("margin");
      expect(json).not.toContain("cogs");
      expect(json).not.toContain("grossProfit");
    }
  });

  it("shows the sell price on the floor, and hides how many sold", () => {
    const floor = projectInventory([row], "floor");
    const json = JSON.stringify(floor);
    expect(json).toContain("32000");
    expect(json).toContain("targetPrice");
    expect(json).not.toContain("soldQty");
    expect(floor[0]).toMatchObject({ available: 4, targetPrice: 32000 });
  });

  it("keeps the sell price for the shop and the catalog, and cost for the owner", () => {
    expect(JSON.stringify(projectInventory([row], "shop"))).toContain("targetPrice");
    expect(JSON.stringify(projectInventory([row], "catalog"))).toContain("targetPrice");
    expect(JSON.stringify(projectInventory([row], "owner"))).toContain("unitCost");
    expect(JSON.stringify(projectInventory([row], "owner"))).toContain("18500");
  });
});

describe("report projection", () => {
  it("drops profit figures when the role cannot see them", () => {
    const report = toClientReport({
      showProfit: false,
      current: {
        revenue: 32000,
        collected: 20000,
        orders: 1,
        units: 1,
        averageOrderValue: 32000,
        refunds: 0,
        grossProfit: 13000,
        netProfit: 9000,
        cogs: 19000,
        expenses: 4000,
        margin: 0.4,
      },
      prior: { revenue: 0, grossProfit: 0, expenses: 0 },
      outstanding: 12000,
      preOrderDeposits: 0,
      preOrderDue: 0,
      openRows: [{ invoiceNo: "26101", customer: "Maya", balance: 12000 }],
      supplierOwed: 5000,
      stockValue: 95000,
      lowStock: [{ sku: "DUNK-UK9", label: "Dunk", onHand: 1, incoming: 0, reorderPoint: 1, unitCost: 18500, value: 18500 }],
      deadStock: [{ sku: "TEE-M", label: "Tee", onHand: 2, unitCost: 4200, value: 8400 }],
    });
    const json = JSON.stringify(report);
    expect(json).not.toContain("grossProfit");
    expect(json).not.toContain("unitCost");
    expect(json).not.toContain("owedToSuppliers");
    expect(json).not.toContain("expenses");
    expect(json).toContain("32000");
    expect(json).toContain("12000");
    expect(report.outstanding).toBe(12000);
  });
});

describe("catalog mapper", () => {
  it("never returns cost", () => {
    const json = JSON.stringify(
      toCatalogProduct({
        id: "prod_1",
        brand: "Nike",
        modelName: "Dunk",
        category: "Shoes",
        status: "ACTIVE",
        variants: [
          {
            sku: "DUNK-UK9",
            sizeLabel: "UK9",
            color: "White",
            targetPrice: 32000,
            available: 4,
            unitCost: 18500,
          },
        ],
      }),
    );
    expect(json).not.toContain("unitCost");
    expect(json).not.toContain("18500");
    expect(json).not.toContain("cost");
    expect(json).not.toContain("supplier");
    expect(json).not.toContain("margin");
    expect(json).toContain("32000");
  });

  it("pages with one extra row", () => {
    expect(pageResult([1, 2, 3], 2, 0).page.next).toBe(2);
    expect(pageResult([1, 2], 2, 0).page.next).toBeNull();
  });
});
