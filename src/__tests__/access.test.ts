import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey } from "@/lib/api-auth";
import { changedFields } from "@/lib/audit";
import { canViewProfit, canVisit, roleAllows } from "@/lib/permissions";

describe("roles", () => {
  it("keeps profit with the owner and the legacy manager", () => {
    expect(canViewProfit("OWNER")).toBe(true);
    expect(canViewProfit("MANAGER")).toBe(true);
    expect(canViewProfit("SALES_MANAGER")).toBe(false);
    expect(canViewProfit("MARKETING")).toBe(false);
    expect(canViewProfit("IT_EXECUTIVE")).toBe(false);
  });

  it("stops marketing and IT from sales, and sales managers from purchases", () => {
    expect(roleAllows("MARKETING", "sales")).toBe(false);
    expect(roleAllows("IT_EXECUTIVE", "purchases")).toBe(false);
    expect(roleAllows("SALES_MANAGER", "sales")).toBe(true);
    expect(roleAllows("SALES_MANAGER", "purchases")).toBe(false);
    expect(roleAllows("OWNER", "team")).toBe(true);
    expect(canVisit("MARKETING", "/sales")).toBe(false);
    expect(canVisit("MARKETING", "/inventory")).toBe(true);
    expect(canVisit("IT_EXECUTIVE", "/inventory/new")).toBe(true);
    expect(canVisit("SALES_MANAGER", "/reports")).toBe(true);
    expect(canVisit("SALES_MANAGER", "/inventory/purchase-orders")).toBe(false);
  });
});

describe("activity diff", () => {
  it("keeps only the fields that changed", () => {
    expect(changedFields({ price: 100, name: "Boot" }, { price: 120, name: "Boot" })).toEqual({
      before: { price: 100 },
      after: { price: 120 },
    });
  });
});

describe("api keys", () => {
  it("hashes the secret and does not keep it in the prefix", () => {
    const key = generateApiKey();
    expect(key.token.startsWith("nl_live_")).toBe(true);
    expect(key.prefix.length).toBe(16);
    expect(key.token.includes(key.hash)).toBe(false);
    expect(hashApiKey(key.token)).toBe(key.hash);
  });
});
