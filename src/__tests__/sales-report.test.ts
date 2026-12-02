import { describe, expect, it } from "vitest";
import { invoiceFinancials } from "@/lib/invoices";
import { canViewProfit } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/periods";
import {
  buildSalesReport,
  classifyStock,
  salesReportCsv,
  type ReportInvoice,
} from "@/lib/sales-report";

const period = {
  start: new Date("2026-12-01T18:30:00.000Z"),
  end: new Date("2026-12-03T18:30:00.000Z"),
};

function item(overrides: Partial<ReportInvoice["items"][number]> = {}): ReportInvoice["items"][number] {
  return {
    id: "line-1",
    qty: 1,
    unitPrice: 10000,
    unitCostAtSale: 6000,
    sku: "BOOT-1",
    brand: "Nike",
    modelName: "Mercurial",
    category: "Football",
    sizeLabel: "UK 9",
    ...overrides,
  };
}

function invoice(overrides: Partial<ReportInvoice> = {}): ReportInvoice {
  return {
    id: "inv-1",
    invoiceNo: "26001",
    issuedDate: new Date("2026-12-02T04:00:00.000Z"),
    status: "ISSUED",
    isPreOrder: false,
    salesChannel: "INSTAGRAM",
    shippingCharge: 0,
    discountAmount: 0,
    items: [item()],
    payments: [],
    returnRecords: [],
    ...overrides,
  };
}

describe("sales and profit report", () => {
  it("matches invoice totals when a payment is voided and a line is returned", () => {
    const invoices = [
      invoice({
        shippingCharge: 500,
        discountAmount: 200,
        payments: [
          { amount: 4000, voidedAt: null },
          { amount: 9000, voidedAt: "2026-12-02" },
        ],
        items: [item({ id: "a", qty: 2, unitPrice: 10000, unitCostAtSale: 6000 }), item({ id: "b", qty: 1, unitPrice: 8000, unitCostAtSale: 5000, sku: "BOOT-2", sizeLabel: "UK 10" })],
        returnRecords: [{ refundAmount: 1000, items: [{ invoiceItemId: "a", qty: 1 }] }],
      }),
      invoice({
        id: "inv-2",
        invoiceNo: "26002",
        status: "RETURNED",
        items: [item({ id: "c", qty: 1, unitPrice: 50000, unitCostAtSale: 20000 })],
        payments: [{ amount: 50000, voidedAt: null }],
        returnRecords: [{ refundAmount: 50000, items: [{ invoiceItemId: "c", qty: 1 }] }],
      }),
      invoice({
        id: "inv-3",
        invoiceNo: "26003",
        status: "CANCELLED",
        items: [item({ id: "d", unitPrice: 7000 })],
      }),
    ];
    const report = buildSalesReport({
      invoices,
      payments: [
        { method: "CASH", amount: 4000, voidedAt: null },
        { method: "BANK", amount: 9000, voidedAt: "2026-12-02" },
        { method: "KOKO", amount: 3000, voidedAt: null },
      ],
      refunds: 1000,
      expenses: [{ category: "Rent", amount: 2000 }],
      period,
    });
    const expected = invoices.reduce(
      (sum, row) => {
        const financials = invoiceFinancials(row);
        return { revenue: sum.revenue + financials.revenue, cogs: sum.cogs + financials.cogs };
      },
      { revenue: 0, cogs: 0 },
    );

    expect(report.revenue).toBe(expected.revenue);
    expect(report.cogs).toBe(expected.cogs);
    expect(report.grossProfit).toBe(expected.revenue - expected.cogs);
    expect(report.collected).toBe(7000);
    expect(report.voidedCollected).toBe(9000);
    expect(report.netCash).toBe(6000);
    expect(report.netProfit).toBe(report.grossProfit - 2000);
    expect(report.orders).toBe(1);
    expect(report.products.reduce((sum, row) => sum + row.revenue, 0)).toBe(report.revenue);
  });

  it("counts a legacy transfer as bank transfer", () => {
    const report = buildSalesReport({
      invoices: [invoice()],
      payments: [
        { method: "BANK", amount: 6000, voidedAt: null },
        { method: "TRANSFER", amount: 4000, voidedAt: null },
        { method: "TRANSFER", amount: 1000, voidedAt: "2026-12-02" },
      ],
      refunds: 0,
      expenses: [],
      period,
    });
    expect(report.collected).toBe(10000);
    expect(report.voidedCollected).toBe(1000);
    expect(report.collectedByMethod).toEqual([
      { method: "BANK", label: "Bank transfer", amount: 10000 },
    ]);
    expect(salesReportCsv(report)).toContain("payment,Bank transfer,,10000");
    expect(salesReportCsv(report)).not.toContain(",Transfer,");
  });

  it("does not invent a margin when a sold unit has no cost", () => {
    const report = buildSalesReport({
      invoices: [invoice({ items: [item({ unitCostAtSale: 0 })] })],
      payments: [],
      refunds: 0,
      expenses: [],
      period,
    });
    expect(report.revenue).toBe(10000);
    expect(report.cogs).toBe(0);
    expect(report.margin).toBeNull();
    expect(report.missingCostUnits).toBe(1);
  });

  it("splits pre-orders from shelf sales and groups the recorded channel", () => {
    const report = buildSalesReport({
      invoices: [
        invoice({ isPreOrder: true, salesChannel: null, items: [item({ unitPrice: 4000, unitCostAtSale: 2000 })] }),
        invoice({ id: "walk", invoiceNo: "26010", salesChannel: "WALK_IN" }),
      ],
      payments: [{ method: "CARD", amount: 1500, voidedAt: null }, { method: "COD", amount: 500, voidedAt: null }],
      refunds: 0,
      expenses: [],
      period,
    });
    expect(report.preOrder.revenue).toBe(4000);
    expect(report.inStock.revenue).toBe(10000);
    expect(report.channels.map((row) => row.label)).toEqual(["Walk-in", "Not recorded"]);
    expect(report.collectedByMethod.map((row) => row.label)).toEqual(["Card", "Cash on delivery"]);
    expect(report.averageOrderValue).toBe(7000);
  });

  it("treats incoming purchase orders as cover for the reorder point", () => {
    const stock = classifyStock(
      [
        { sku: "A", label: "A", onHand: 0, incoming: 2, reorderPoint: 1, unitCost: 1000 },
        { sku: "B", label: "B", onHand: 1, incoming: 0, reorderPoint: 1, unitCost: 500 },
        { sku: "C", label: "C", onHand: 3, incoming: 0, reorderPoint: 1, unitCost: 100 },
      ],
      new Map([["C", 1]]),
    );
    expect(stock.lowStock.map((row) => row.sku)).toEqual(["B"]);
    expect(stock.deadStock.map((row) => row.sku)).toEqual(["B"]);
    expect(stock.stockValue).toBe(1 * 500 + 3 * 100);
  });

  it("exports product revenue that adds back to the summary", () => {
    const report = buildSalesReport({
      invoices: [invoice()],
      payments: [{ method: "CASH", amount: 10000, voidedAt: null }],
      refunds: 0,
      expenses: [],
      period,
    });
    const csv = salesReportCsv(report);
    expect(csv).toContain("summary,Revenue,1,10000,6000,4000,0");
    expect(csv).toContain("product,Nike Mercurial,1,10000,6000,4000,0");
    expect(report.trend.map((day) => day.revenue)).toEqual([10000, 0]);
    expect(report.trend.reduce((sum, day) => sum + day.grossProfit, 0)).toBe(report.grossProfit);
  });

  it("compares this month with the same days last month in Colombo", () => {
    const resolved = resolvePeriod({
      preset: "month",
      now: new Date("2026-12-02T12:00:00.000Z"),
    });
    expect(resolved.start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(resolved.end.toISOString()).toBe("2026-12-02T18:30:00.000Z");
    expect(resolved.priorStart.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(resolved.priorEnd.toISOString()).toBe("2026-11-02T18:30:00.000Z");
  });

  it("keeps profit visible to the owner and hidden from sales staff", () => {
    expect(canViewProfit("OWNER")).toBe(true);
    expect(canViewProfit("MANAGER")).toBe(true);
    expect(canViewProfit("STAFF")).toBe(false);
    expect(canViewProfit("SALES")).toBe(false);
  });
});
