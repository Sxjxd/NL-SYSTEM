import { describe, expect, it } from "vitest";
import {
  coverWaiting,
  formatPoNo,
  isOverdue,
  purchaseOrderMoney,
  shippingForReceipt,
  statusAfterReceipt,
} from "@/lib/purchase-orders";

describe("purchase orders", () => {
  it("keeps the supplier balance after a voided deposit", () => {
    const money = purchaseOrderMoney({
      shippingCost: 2000,
      lines: [{ qty: 2, unitCost: 10000 }],
      payments: [
        { amount: 5000, voidedAt: null },
        { amount: 9000, voidedAt: "2026-12-01" },
      ],
    });
    expect(money).toEqual({ goods: 20000, total: 22000, paid: 5000, balance: 17000 });
  });

  it("moves from ordered to partial to received", () => {
    expect(statusAfterReceipt([{ qty: 4, qtyReceived: 0 }])).toBe("ORDERED");
    expect(statusAfterReceipt([{ qty: 4, qtyReceived: 1 }])).toBe("PARTLY_RECEIVED");
    expect(
      statusAfterReceipt([
        { qty: 4, qtyReceived: 4 },
        { qty: 2, qtyReceived: 2 },
      ]),
    ).toBe("RECEIVED");
  });

  it("gives the last receipt the remaining shipping", () => {
    const first = shippingForReceipt({
      shippingCost: 1000,
      poGoodsTotal: 40000,
      lineQty: 4,
      lineUnitCost: 10000,
      qtyAlreadyReceived: 0,
      qtyNow: 1,
    });
    const last = shippingForReceipt({
      shippingCost: 1000,
      poGoodsTotal: 40000,
      lineQty: 4,
      lineUnitCost: 10000,
      qtyAlreadyReceived: 3,
      qtyNow: 1,
    });
    expect(first).toBe(250);
    expect(last).toBe(250);
  });

  it("covers the oldest pre-orders and leaves the rest for the shelf", () => {
    const result = coverWaiting(5, [
      { invoiceNo: "26020", customerName: "Nimal", qty: 2, openedAt: 20 },
      { invoiceNo: "26019", customerName: "Sajid", qty: 1, openedAt: 10 },
    ]);
    expect(result.covered.map((row) => row.invoiceNo)).toEqual(["26019", "26020"]);
    expect(result.shelfQty).toBe(2);
  });

  it("marks a late open order overdue", () => {
    expect(
      isOverdue({
        status: "ORDERED",
        expectedArrival: new Date("2026-12-01T00:00:00.000Z"),
        today: new Date("2026-12-02T00:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      isOverdue({
        status: "RECEIVED",
        expectedArrival: new Date("2026-12-01T00:00:00.000Z"),
        today: new Date("2026-12-02T00:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("builds a per-year purchase order number", () => {
    expect(formatPoNo(new Date("2026-12-02T00:00:00.000Z"), 7)).toBe("PO26007");
  });
});
