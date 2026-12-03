import { describe, expect, it } from "vitest";
import { canDeactivate, canDemote } from "@/lib/team-rules";

describe("team rules", () => {
  it("keeps the last owner and allows a sales manager to be deactivated", () => {
    expect(canDeactivate("owner1", { userId: "owner1", role: "OWNER" }, 1)).toBe(false);
    expect(canDeactivate("owner1", { userId: "sm", role: "SALES_MANAGER" }, 1)).toBe(true);
  });

  it("stops an owner demoting themselves", () => {
    expect(canDemote("owner1", { userId: "owner1", role: "OWNER" }, "SALES_MANAGER")).toBe(false);
    expect(canDemote("owner1", { userId: "sm", role: "SALES_MANAGER" }, "MARKETING")).toBe(true);
  });
});
