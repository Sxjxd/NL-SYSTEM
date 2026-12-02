import { describe, expect, it } from "vitest";
import {
  legacyOnHand,
  openReservationsFromMovements,
  planReceiptFulfillment,
  stockPosition,
} from "@/lib/stock-ledger";
import { customerContact, customerLabel, normalizeInstagram, normalizePhone } from "@/lib/customer-identity";

describe("stockPosition", () => {
  it("keeps reservations off the shelf", () => {
    const position = stockPosition([
      { qtyDelta: 2, reservedDelta: 0 },
      { qtyDelta: 0, reservedDelta: 5 },
    ]);
    expect(position).toEqual({ onHand: 2, reserved: 5, available: 2 });
  });

  it("a receipt that fills a pre-order leaves only the surplus on hand", () => {
    const position = stockPosition([
      { qtyDelta: 2, reservedDelta: 0 },
      { qtyDelta: 0, reservedDelta: 5 },
      { qtyDelta: 4, reservedDelta: 0 },
      { qtyDelta: 0, reservedDelta: -4 },
      { qtyDelta: -4, reservedDelta: 0 },
    ]);
    expect(position).toEqual({ onHand: 2, reserved: 1, available: 2 });
  });
});

describe("planReceiptFulfillment", () => {
  it("fills the oldest pre-order first and does not take more than the receipt", () => {
    const fills = planReceiptFulfillment({
      receivedQty: 4,
      reservations: [
        { invoiceItemId: "later", remaining: 3, openedAt: 20 },
        { invoiceItemId: "earlier", remaining: 5, openedAt: 10 },
      ],
    });
    expect(fills).toEqual([
      { invoiceItemId: "earlier", qty: 4 },
    ]);
  });
});

describe("openReservationsFromMovements", () => {
  it("nets releases against the original reservation", () => {
    const open = openReservationsFromMovements([
      { invoiceItemId: "a", reservedDelta: 5, occurredAt: new Date("2026-01-01") },
      { invoiceItemId: "a", reservedDelta: -2, occurredAt: new Date("2026-01-02") },
      { invoiceItemId: null, reservedDelta: 9, occurredAt: new Date("2026-01-01") },
    ]);
    expect(open).toEqual([
      { invoiceItemId: "a", remaining: 3, openedAt: new Date("2026-01-01").getTime() },
    ]);
  });
});

describe("legacyOnHand", () => {
  it("matches the pre-ledger formula, including issued pre-orders", () => {
    expect(
      legacyOnHand({
        stockIns: [{ qty: 10 }],
        adjustments: [{ qtyDelta: -1 }],
        invoiceItems: [
          { qty: 4, invoice: { status: "ISSUED" } },
          { qty: 3, invoice: { status: "RETURNED" } },
          { qty: 2, invoice: { status: "CANCELLED" } },
        ],
      }),
    ).toBe(5);
  });
});

describe("customer identity", () => {
  it("normalizes phone and instagram and shows both beside the name", () => {
    expect(normalizePhone("077 123 4567")).toBe("0771234567");
    expect(normalizePhone("  ")).toBeNull();
    expect(normalizeInstagram("@Nimal")).toBe("nimal");
    expect(customerContact({ phone: "0771234567", instagramHandle: "nimal" })).toBe(
      "0771234567 · @nimal",
    );
    expect(customerLabel({ name: "Nimal", phone: "0771234567", instagramHandle: null })).toBe(
      "Nimal · 0771234567",
    );
  });
});
