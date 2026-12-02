import { describe, expect, it } from "vitest";
import { adjustmentsForFullReturnStatus } from "@/lib/return-stock";

describe("adjustmentsForFullReturnStatus", () => {
  it("keeps damaged units out and reverses partial restocks", () => {
    const adjustments = adjustmentsForFullReturnStatus({
      invoiceNo: "20260012",
      priorReturnItems: [
        { variantId: "damaged", qty: 1, restock: false },
        { variantId: "restocked", qty: 2, restock: true },
      ],
      priorRestockAdjustments: [{ variantId: "restocked", qtyDelta: 2 }],
    });

    expect(adjustments).toEqual([
      {
        variantId: "damaged",
        qtyDelta: -1,
        reason: "Not restocked",
        notes: "Full return of 20260012: kept out of stock (return was not restocked)",
      },
      {
        variantId: "restocked",
        qtyDelta: -2,
        reason: "Full return status",
        notes: "Full return of 20260012: reversal of partial restock so stock is not counted twice",
      },
    ]);
  });

  it("does nothing when the invoice had no earlier returns", () => {
    expect(
      adjustmentsForFullReturnStatus({
        invoiceNo: "20260001",
        priorReturnItems: [],
        priorRestockAdjustments: [],
      }),
    ).toEqual([]);
  });
});
