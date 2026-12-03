import { describe, expect, it } from "vitest";
import {
  canViewProfit,
  canVisit,
  homeForRole,
  inventoryMode,
  roleAllows,
  type Capability,
} from "@/lib/permissions";

const CAPABILITIES: Capability[] = [
  "profit",
  "sales",
  "customers",
  "expenses",
  "purchases",
  "stockRead",
  "stockWrite",
  "catalogRead",
  "catalogWrite",
  "storefront",
  "team",
  "audit",
  "backup",
  "apiKeys",
];

const MATRIX: Record<string, Capability[]> = {
  OWNER: CAPABILITIES,
  SALES_MANAGER: ["sales", "customers", "stockRead", "stockWrite", "catalogRead"],
  MARKETING: ["stockRead", "catalogRead"],
  IT_EXECUTIVE: ["stockRead", "catalogRead", "catalogWrite", "storefront"],
  MANAGER: ["profit", "sales", "customers", "expenses", "stockRead", "stockWrite", "catalogRead"],
  STAFF: ["stockRead", "catalogRead"],
};

describe("role matrix", () => {
  it("allows exactly the capabilities in the matrix", () => {
    for (const [role, allowed] of Object.entries(MATRIX)) {
      for (const capability of CAPABILITIES) {
        expect(roleAllows(role, capability)).toBe(allowed.includes(capability));
      }
    }
  });

  it("keeps profit with the owner and the legacy manager", () => {
    expect(canViewProfit("OWNER")).toBe(true);
    expect(canViewProfit("MANAGER")).toBe(true);
    expect(canViewProfit("SALES_MANAGER")).toBe(false);
    expect(canViewProfit("MARKETING")).toBe(false);
    expect(canViewProfit("IT_EXECUTIVE")).toBe(false);
    expect(canViewProfit("STAFF")).toBe(false);
  });
});

describe("paths", () => {
  it("lets marketing see the floor and nothing financial", () => {
    expect(canVisit("MARKETING", "/inventory")).toBe(true);
    for (const path of [
      "/sales",
      "/sales/26101",
      "/customers",
      "/reports",
      "/insights",
      "/expenses",
      "/inventory/DUNK-UK9/edit",
      "/inventory/receive",
      "/invoices/26101/print",
      "/settings/team",
      "/activity",
      "/storefront",
      "/backup",
    ]) {
      expect(canVisit("MARKETING", path)).toBe(false);
    }
  });

  it("lets IT edit the catalog and the storefront, not sales or stock counts", () => {
    expect(canVisit("IT_EXECUTIVE", "/inventory")).toBe(true);
    expect(canVisit("IT_EXECUTIVE", "/inventory/new")).toBe(true);
    expect(canVisit("IT_EXECUTIVE", "/inventory/DUNK-UK9/edit")).toBe(true);
    expect(canVisit("IT_EXECUTIVE", "/storefront")).toBe(true);
    for (const path of [
      "/sales",
      "/reports",
      "/inventory/purchase-orders",
      "/inventory/adjust",
      "/activity",
    ]) {
      expect(canVisit("IT_EXECUTIVE", path)).toBe(false);
    }
  });

  it("lets a sales manager sell and count stock without cost screens", () => {
    for (const path of [
      "/dashboard",
      "/sales",
      "/customers",
      "/inventory",
      "/inventory/adjust",
      "/reports",
      "/invoices/26101/print",
    ]) {
      expect(canVisit("SALES_MANAGER", path)).toBe(true);
    }
    for (const path of [
      "/insights",
      "/expenses",
      "/inventory/purchase-orders",
      "/inventory/DUNK-UK9/edit",
      "/activity",
      "/settings/team",
      "/backup",
    ]) {
      expect(canVisit("SALES_MANAGER", path)).toBe(false);
    }
    expect(canVisit("SALES_MANAGER", "/reports")).toBe(true);
    expect(canVisit("SALES_MANAGER", "/insights")).toBe(false);
    expect(canVisit("MARKETING", "/invoices/26101/print")).toBe(false);
  });

  it("lets the owner open every guarded path and unknown paths", () => {
    for (const path of [
      "/dashboard",
      "/sales",
      "/customers",
      "/inventory",
      "/inventory/adjust",
      "/inventory/DUNK-UK9/edit",
      "/reports",
      "/insights",
      "/expenses",
      "/invoices/26101/print",
      "/activity",
      "/settings/team",
      "/backup",
      "/storefront",
      "/settings/api-keys",
      "/no-such-page",
    ]) {
      expect(canVisit("OWNER", path)).toBe(true);
    }
  });

  it("denies unknown paths except for the owner", () => {
    expect(canVisit("SALES_MANAGER", "/no-such-page")).toBe(false);
    expect(canVisit("OWNER", "/no-such-page")).toBe(true);
    expect(canVisit("MARKETING", "")).toBe(false);
    expect(canVisit("OWNER", "")).toBe(true);
  });

  it("sends people without sales home to inventory", () => {
    expect(homeForRole("OWNER")).toBe("/dashboard");
    expect(homeForRole("SALES_MANAGER")).toBe("/dashboard");
    expect(homeForRole("MARKETING")).toBe("/inventory");
    expect(homeForRole("IT_EXECUTIVE")).toBe("/inventory");
    expect(inventoryMode("OWNER")).toBe("owner");
    expect(inventoryMode("MANAGER")).toBe("owner");
    expect(inventoryMode("IT_EXECUTIVE")).toBe("catalog");
    expect(inventoryMode("MARKETING")).toBe("floor");
    expect(inventoryMode("STAFF")).toBe("floor");
    expect(inventoryMode("SALES_MANAGER")).toBe("shop");
  });
});
