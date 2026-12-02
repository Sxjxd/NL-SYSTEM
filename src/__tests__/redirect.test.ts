import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/redirect";

describe("safeRedirectPath", () => {
  it("keeps ordinary in-app paths", () => {
    expect(safeRedirectPath("/inventory")).toBe("/inventory");
    expect(safeRedirectPath("/sales/NL-1")).toBe("/sales/NL-1");
    expect(safeRedirectPath("/sales?page=2")).toBe("/sales?page=2");
  });

  it("rejects protocol-relative and off-site targets", () => {
    expect(safeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("https://nl-system.vercel.app/inventory")).toBe("/dashboard");
  });

  it("does not send a signed-in user back to the login form", () => {
    expect(safeRedirectPath("/login")).toBe("/dashboard");
    expect(safeRedirectPath("")).toBe("/dashboard");
    expect(safeRedirectPath(null)).toBe("/dashboard");
  });
});
