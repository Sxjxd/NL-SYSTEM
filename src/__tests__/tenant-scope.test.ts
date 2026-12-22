import { describe, expect, it } from "vitest";
import { lookupWhere, scopeTenantArgs } from "@/lib/tenant-scope";

describe("scopeTenantArgs", () => {
  it("AND-s the business onto list filters so OR search cannot escape it", () => {
    const scoped = scopeTenantArgs(
      "findMany",
      { where: { OR: [{ sku: { contains: "boot" } }] } },
      "biz_nitro_labs",
    );
    expect(scoped.args.where).toEqual({
      AND: [{ OR: [{ sku: { contains: "boot" } }] }, { businessId: "biz_nitro_labs" }],
    });
  });

  it("stamps businessId onto creates without dropping nested writes", () => {
    const scoped = scopeTenantArgs(
      "create",
      {
        data: {
          invoiceNo: "20260001",
          items: { create: [{ qty: 1 }] },
        },
      },
      "biz_nitro_labs",
    );
    expect(scoped.args.data).toEqual({
      invoiceNo: "20260001",
      businessId: "biz_nitro_labs",
      items: { create: [{ qty: 1, businessId: "biz_nitro_labs" }] },
    });
  });

  it("stamps businessId onto upsert creates", () => {
    const scoped = scopeTenantArgs(
      "upsert",
      { where: { name: "Walk-in" }, create: { name: "Walk-in" }, update: { active: true } },
      "biz_nitro_labs",
    );
    expect(scoped.kind).toBe("upsert");
    expect(scoped.args.create).toEqual({ name: "Walk-in", businessId: "biz_nitro_labs" });
  });
});

describe("lookupWhere", () => {
  it("flattens a compound unique key so findFirst can read it", () => {
    expect(
      lookupWhere({
        businessId_key: { businessId: "biz_nitro_labs", key: "invoice:26" },
      }),
    ).toEqual({ businessId: "biz_nitro_labs", key: "invoice:26" });
  });

  it("leaves a normal id filter unchanged", () => {
    expect(lookupWhere({ id: "inv_1" })).toEqual({ id: "inv_1" });
  });
});
