import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NEW_PRODUCT_STATUS } from "@/lib/catalog";
import { canViewProfit } from "@/lib/permissions";
import { reissueStockError } from "@/lib/reissue-stock";

describe("customer profit visibility", () => {
  it("hides gross profit from a sales manager and keeps it for the owner", () => {
    expect(canViewProfit("SALES_MANAGER")).toBe(false);
    expect(canViewProfit("OWNER")).toBe(true);
  });
});

describe("new catalog products", () => {
  it("start as Draft so they stay off the future storefront", () => {
    expect(NEW_PRODUCT_STATUS).toBe("DRAFT");
  });

  it("CSV import creates products with the same Draft status", () => {
    const source = readFileSync("src/app/(app)/import/actions.ts", "utf8");
    expect(source).toContain("NEW_PRODUCT_STATUS");
    expect(source).toMatch(/status:\s*NEW_PRODUCT_STATUS/);
  });
});

describe("reissue stock check", () => {
  it("blocks an in-stock re-issue when the shelf cannot cover the line", () => {
    expect(reissueStockError({ sku: "DUNK-UK9", requested: 2, onHand: 1, isPreOrder: false })).toBe(
      "DUNK-UK9 has only 1 on hand. Requested 2. Use pre-order to reserve the next shipment.",
    );
  });

  it("allows a pre-order re-issue even when the shelf is empty", () => {
    expect(reissueStockError({ sku: "DUNK-UK9", requested: 2, onHand: 0, isPreOrder: true })).toBeNull();
  });

  it("allows an in-stock re-issue when on-hand covers the line", () => {
    expect(reissueStockError({ sku: "DUNK-UK9", requested: 2, onHand: 2, isPreOrder: false })).toBeNull();
  });
});
