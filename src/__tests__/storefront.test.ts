import { describe, expect, it } from "vitest";
import { discountIsValid, nextSlug, slugify } from "@/lib/storefront";
import { quoteDiscount } from "@/lib/discounts";
import { invoiceFinancials } from "@/lib/invoices";

describe("storefront slugs and discounts", () => {
  it("slugifies a name and avoids collisions", () => {
    expect(slugify("Dunk Low")).toBe("dunk-low");
    expect(nextSlug("dunk-low", ["dunk-low"])).toBe("dunk-low-2");
  });

  it("rejects a bad percent, a zero fixed amount, and an end before the start", () => {
    expect(discountIsValid({ kind: "PERCENT", amount: 0 })).toBe(false);
    expect(discountIsValid({ kind: "PERCENT", amount: 101 })).toBe(false);
    expect(discountIsValid({ kind: "FIXED_LKR", amount: 0 })).toBe(false);
    expect(
      discountIsValid({ kind: "PERCENT", amount: 10, startsAt: "2026-12-04", endsAt: "2026-12-03" }),
    ).toBe(false);
    expect(discountIsValid({ kind: "PERCENT", amount: 10 })).toBe(true);
  });
});

describe("shop discount codes", () => {
  const lines = [
    { productId: "shoe", qty: 1, unitPrice: 32000 },
    { productId: "tee", qty: 2, unitPrice: 4500 },
  ];

  it("rounds a percent to whole LKR and leaves shipping outside the base", () => {
    const quote = quoteDiscount({
      kind: "PERCENT",
      amount: 10,
      lines,
      collectionProductIds: null,
    });
    expect(quote).toEqual({ eligibleSubtotal: 41000, discountAmount: 4100 });
  });

  it("caps a fixed code at the eligible merchandise", () => {
    expect(
      quoteDiscount({ kind: "FIXED_LKR", amount: 5000, lines, collectionProductIds: ["tee"] }),
    ).toEqual({ eligibleSubtotal: 9000, discountAmount: 5000 });
    expect(
      quoteDiscount({ kind: "FIXED_LKR", amount: 50000, lines, collectionProductIds: ["tee"] }),
    ).toEqual({ eligibleSubtotal: 9000, discountAmount: 9000 });
  });

  it("records revenue net of the code", () => {
    const quote = quoteDiscount({
      kind: "PERCENT",
      amount: 10,
      lines: [{ productId: "shoe", qty: 1, unitPrice: 32000 }],
      collectionProductIds: null,
    });
    if ("error" in quote) throw new Error(quote.error);
    const money = invoiceFinancials({
      status: "ISSUED",
      shippingCharge: 500,
      discountAmount: quote.discountAmount,
      items: [{ id: "line", qty: 1, unitPrice: 32000, unitCostAtSale: 18500 }],
      payments: [],
    });
    expect(quote.discountAmount).toBe(3200);
    expect(money.revenue).toBe(32000 + 500 - 3200);
  });
});
