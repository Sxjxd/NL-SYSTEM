import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { toActionError } from "@/lib/errors";

describe("toActionError", () => {
  it("returns a thrown validation message unchanged", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toActionError(new Error("Unknown or archived SKU: ADIPREDUK3SOL"), "Could not create invoice.")).toBe(
      "Unknown or archived SKU: ADIPREDUK3SOL",
    );
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("logs Prisma failures and appends the first safe line to the fallback", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Prisma.PrismaClientValidationError(
      "Unknown argument `businessId_key`. Available options are marked with ?.",
      { clientVersion: "6.19.3" },
    );
    const message = toActionError(error, "Could not create invoice. Please check the sale details.", {
      action: "createSale",
      preOrder: true,
      skus: ["ADIPREDUK3SOL"],
    });
    expect(message).toContain("Could not create invoice. Please check the sale details.");
    expect(message).toContain("Unknown argument `businessId_key`");
    expect(spy).toHaveBeenCalledWith(
      "[createSale]",
      expect.objectContaining({
        preOrder: true,
        skus: ["ADIPREDUK3SOL"],
      }),
    );
    spy.mockRestore();
  });
});
