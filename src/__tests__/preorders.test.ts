import { describe, expect, it } from "vitest";
import {
  ageInDays,
  ageLabel,
  groupByProduct,
  paymentSummary,
  phoneLinks,
  preorderMatches,
  summarizeOpen,
  waitingQty,
  type PreorderView,
} from "@/lib/preorders";

function order(overrides: Partial<PreorderView> = {}): PreorderView {
  return {
    id: "1",
    invoiceNo: "26019",
    href: "/sales/26019",
    customerName: "Sajid",
    phone: "0777123456",
    instagram: "sajid.nl",
    telHref: "tel:+94777123456",
    whatsappHref: "https://wa.me/94777123456",
    ageDays: 18,
    stage: "AWAITING_SHIPMENT",
    revenue: 42900,
    paid: 15000,
    balance: 27900,
    items: [
      {
        id: "it",
        title: "Nike Mercurial Superfly 11 Academy",
        variantLabel: "UK 10 · Metallic Gold/Green Glow",
        sku: "NIKMERCUK10MET",
        imageUrl: null,
        qty: 1,
        waiting: 1,
      },
    ],
    ...overrides,
  };
}

describe("pre-order view helpers", () => {
  it("counts whole days since the invoice date", () => {
    expect(ageInDays(new Date("2026-11-20T15:00:00Z"), new Date("2026-12-02T01:00:00Z"))).toBe(12);
    expect(ageLabel(0)).toBe("Today");
    expect(ageLabel(12)).toBe("12 days waiting");
  });

  it("turns a local mobile into call and WhatsApp links", () => {
    expect(phoneLinks("077 712 3456")).toEqual({
      telHref: "tel:+94777123456",
      whatsappHref: "https://wa.me/94777123456",
    });
    expect(phoneLinks("")).toEqual({ telHref: null, whatsappHref: null });
  });

  it("treats a new reservation and a legacy awaiting line as still waiting", () => {
    expect(waitingQty({ qty: 1, reserved: 1 }, "PREPARING")).toBe(1);
    expect(waitingQty({ qty: 1, reserved: 0 }, "AWAITING_SHIPMENT")).toBe(1);
    expect(waitingQty({ qty: 1, reserved: 0 }, "PREPARING")).toBe(0);
  });

  it("labels deposits separately from paid and unpaid", () => {
    expect(paymentSummary({ paid: 15000, balance: 27900 }).label).toBe("Deposit");
    expect(paymentSummary({ paid: 38500, balance: 0 }).label).toBe("Paid");
    expect(paymentSummary({ paid: 0, balance: 51200 }).label).toBe("Unpaid");
  });

  it("summarizes only orders that are not delivered", () => {
    const summary = summarizeOpen([
      order(),
      order({ id: "2", stage: "DELIVERED", ageDays: 40, balance: 0, revenue: 1000, items: [] }),
    ]);
    expect(summary).toMatchObject({ orders: 1, units: 1, balance: 27900, oldest: 18 });
  });

  it("searches customer, phone, instagram, invoice, and product", () => {
    const row = order();
    expect(preorderMatches(row, "sajid.nl")).toBe(true);
    expect(preorderMatches(row, "26019")).toBe(true);
    expect(preorderMatches(row, "mercurial")).toBe(true);
    expect(preorderMatches(row, "predator")).toBe(false);
  });

  it("groups lines under the product a customer is waiting for", () => {
    const groups = groupByProduct([
      order(),
      order({
        id: "2",
        invoiceNo: "26027",
        customerName: "Nimal",
        items: [
          {
            id: "b",
            title: "Puma Future 9",
            variantLabel: "UK 10 · White/Orange",
            sku: "PUM",
            imageUrl: null,
            qty: 1,
            waiting: 1,
          },
        ],
      }),
    ]);
    expect(groups.map((group) => group.title)).toEqual([
      "Nike Mercurial Superfly 11 Academy",
      "Puma Future 9",
    ]);
    expect(groups[1]?.rows[0]?.order.customerName).toBe("Nimal");
  });
});
