"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { resolveDiscountCode } from "@/lib/discount-apply";
import { prisma, resolveBusinessId } from "@/lib/prisma";
import { formatInvoiceNo, formatLkr, invoiceYearKey } from "@/lib/format";
import { effectiveUnitCost } from "@/lib/costing";
import { toActionError } from "@/lib/errors";
import { lockInvoiceSequence, lockStockParticipants } from "@/lib/locks";
import { resolveCustomer } from "@/lib/resolve-customer";
import { onHandQty, postSaleOrReservation } from "@/lib/stock-post";
import { canonicalPaymentMethod, paymentMethodValues } from "@/lib/payment-methods";
import { parseSalesChannel } from "@/lib/sales-channel";
import { PaymentMethod } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type SaleActionState = {
  ok?: boolean;
  error?: string;
};

const saleItemSchema = z.object({
  sku: z.string().min(1).max(50),
  qty: z.coerce.number().int().positive(),
  unitPrice: z.coerce.number().int().positive(),
});

const optionalMoney = (schema: z.ZodType<number>) =>
  z.preprocess((value) => (value === "" || value == null ? undefined : value), schema.optional());

const optionalPaymentMethod = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.enum(paymentMethodValues).optional(),
);

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (value == null ? "" : value),
    z.string().max(max).optional().or(z.literal("")),
  );

const saleSchema = z.object({
  date: z.string().min(1),
  customerName: z.string().min(1).max(80),
  customerPhone: optionalText(40),
  customerInstagram: optionalText(60),
  customerAddress: optionalText(240),
  items: z.array(saleItemSchema).min(1),
  shippingCharge: optionalMoney(z.coerce.number().int().nonnegative()),
  discountAmount: optionalMoney(z.coerce.number().int().nonnegative()),
  discountCode: optionalText(40),
  preferredPaymentMethod: z.enum(paymentMethodValues).optional(),
  paymentMethod: optionalPaymentMethod,
  paymentAmount: optionalMoney(z.coerce.number().int().positive()),
});

const variantStockInclude = {
  stockIns: true,
  adjustments: true,
  invoiceItems: { include: { invoice: { select: { status: true } } } },
} as const;

export async function createSale(
  _prevState: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const rawItems = formData.get("items");
  let items: unknown = [];
  if (typeof rawItems === "string") {
    try {
      items = JSON.parse(rawItems);
    } catch {
      items = [];
    }
  }

  const parsed = saleSchema.safeParse({
    date: formData.get("date"),
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
    customerInstagram: formData.get("customerInstagram"),
    customerAddress: formData.get("customerAddress"),
    items,
    shippingCharge: formData.get("shippingCharge"),
    discountAmount: formData.get("discountAmount"),
    discountCode: formData.get("discountCode"),
    preferredPaymentMethod: formData.get("preferredPaymentMethod"),
    paymentMethod: formData.get("paymentMethod"),
    paymentAmount: formData.get("paymentAmount"),
  });

  if (!parsed.success) {
    return { error: "Please complete the sale details before creating the invoice." };
  }

  const v = parsed.data;
  const issuedDate = new Date(v.date);
  const shippingCharge = Number.isFinite(v.shippingCharge as number)
    ? Number(v.shippingCharge)
    : 0;
  const typedDiscount = Number.isFinite(v.discountAmount as number)
    ? Number(v.discountAmount)
    : 0;
  const discountCodeInput = (v.discountCode ?? "").trim();
  if (discountCodeInput && typedDiscount > 0) {
    return { error: "Use a discount code or an amount, not both." };
  }
  let discountAmount = typedDiscount;
  const itemsTotal = v.items.reduce(
    (sum, item) => sum + item.qty * item.unitPrice,
    0,
  );
  const subtotal = itemsTotal + shippingCharge;
  if (!discountCodeInput && discountAmount > subtotal) {
    return { error: "Discount cannot exceed the item total plus shipping." };
  }
  const invoiceTotal = subtotal - discountAmount;

  if (
    !discountCodeInput &&
    Number.isFinite(v.paymentAmount as number) &&
    Number(v.paymentAmount) > invoiceTotal
  ) {
    return { error: "Payment amount cannot exceed the invoice total." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const businessId = await resolveBusinessId();
      const yearKey = invoiceYearKey(issuedDate);
      const counterKey = `invoice:${yearKey}`;
      await lockInvoiceSequence(tx, `${businessId}:${counterKey}`);
      const latestYearInvoice = await tx.invoice.findFirst({
        where: { invoiceNo: { startsWith: yearKey } },
        orderBy: { invoiceNo: "desc" },
        select: { invoiceNo: true },
      });
      const latestYearOrder = latestYearInvoice
        ? Number.parseInt(latestYearInvoice.invoiceNo.slice(2), 10) || 0
        : 0;
      const counter = await tx.counter.upsert({
        where: { businessId_key: { businessId, key: counterKey } },
        update: { value: { increment: 1 } },
        create: { businessId, key: counterKey, value: latestYearOrder + 1 },
        select: { value: true },
      });

      const invoiceNo = formatInvoiceNo(issuedDate, counter.value);

      const customer = await resolveCustomer(tx, {
        customerId: typeof formData.get("customerId") === "string" ? String(formData.get("customerId")) : null,
        name: v.customerName,
        phone: v.customerPhone,
        instagramHandle: v.customerInstagram,
        address: v.customerAddress,
      });

      const skus = v.items.map((i) => i.sku.trim());
      const variants = await tx.variant.findMany({
        where: { sku: { in: skus }, active: true },
        select: { id: true, sku: true },
      });
      const bySkuId = new Map(variants.map((vv) => [vv.sku, vv]));
      for (const sku of skus) {
        if (!bySkuId.get(sku)) throw new Error(`Unknown or archived SKU: ${sku}`);
      }

      await lockStockParticipants(tx, {
        variantIds: variants.map((variant) => variant.id),
      });
      const locked = await tx.variant.findMany({
        where: { id: { in: variants.map((variant) => variant.id) }, active: true },
        include: variantStockInclude,
      });
      const bySku = new Map(locked.map((vv) => [vv.sku, vv]));

      const requestedBySku = new Map<string, number>();
      for (const item of v.items) {
        const sku = item.sku.trim();
        requestedBySku.set(sku, (requestedBySku.get(sku) ?? 0) + item.qty);
      }

      let appliedCode: string | null = null;
      let catalogDiscountId: string | null = null;
      if (discountCodeInput) {
        const quote = await resolveDiscountCode(
          tx,
          discountCodeInput,
          v.items.map((item) => {
            const variant = bySku.get(item.sku.trim());
            if (!variant) throw new Error(`Unknown or archived SKU: ${item.sku.trim()}`);
            return { productId: variant.productId, qty: item.qty, unitPrice: item.unitPrice };
          }),
        );
        if ("error" in quote) throw new Error(quote.error);
        discountAmount = quote.discountAmount;
        appliedCode = quote.discountCode;
        catalogDiscountId = quote.catalogDiscountId;
      }
      const saleTotal = itemsTotal + shippingCharge - discountAmount;
      if (
        Number.isFinite(v.paymentAmount as number) &&
        Number(v.paymentAmount) > saleTotal
      ) {
        throw new Error("Payment amount cannot exceed the invoice total.");
      }

      const isPreOrder = formData.get("preOrder") === "true";

      if (!isPreOrder) {
        for (const [sku, requested] of requestedBySku) {
          const variant = bySku.get(sku);
          if (!variant) throw new Error(`Unknown or archived SKU: ${sku}`);
          const available = await onHandQty(tx, variant.id);
          if (requested > available) {
            throw new Error(
              `${sku} has only ${available} on hand. Requested ${requested}. Use pre-order to reserve the next shipment.`,
            );
          }
        }
      }

      const invoice = await tx.invoice.create({
        data: {
          businessId,
          invoiceNo,
          issuedDate,
          status: "ISSUED",
          shippingCharge,
          discountAmount,
          discountCode: appliedCode,
          catalogDiscountId,
          preferredPaymentMethod: v.preferredPaymentMethod
            ? (canonicalPaymentMethod(v.preferredPaymentMethod) as PaymentMethod)
            : undefined,
          salesChannel: parseSalesChannel(formData.get("salesChannel")),
          isPreOrder,
          fulfillmentStatus: isPreOrder ? "AWAITING_SHIPMENT" : "DELIVERED",
          customerId: customer.id,
          items: {
            create: v.items.map((it) => {
              const variant = bySku.get(it.sku.trim());
              if (!variant) throw new Error(`Unknown or archived SKU: ${it.sku.trim()}`);
              const latestStockIn =
                variant.stockIns.length === 0
                  ? null
                  : [...variant.stockIns].sort(
                      (a, b) => b.receivedDate.getTime() - a.receivedDate.getTime(),
                    )[0]!;
              return {
                businessId,
                variantId: variant.id,
                qty: it.qty,
                unitPrice: it.unitPrice,
                unitCostAtSale: latestStockIn
                  ? effectiveUnitCost({
                      qty: latestStockIn.qty,
                      unitCost: latestStockIn.unitCost,
                      extraCost: latestStockIn.extraCost ?? null,
                    })
                  : 0,
              };
            }),
          },
        },
        include: { items: { select: { id: true, variantId: true, qty: true } } },
      });

      for (const item of invoice.items) {
        await postSaleOrReservation(
          tx,
          item,
          isPreOrder,
          isPreOrder ? `Pre-order ${invoiceNo}` : `Sale ${invoiceNo}`,
        );
      }

      const paymentMethod = v.paymentMethod ?? v.preferredPaymentMethod;
      if (
        paymentMethod &&
        Number.isFinite(v.paymentAmount as number) &&
        Number(v.paymentAmount) > 0
      ) {
        const payment = await tx.payment.create({
          data: {
            businessId,
            invoiceId: invoice.id,
            date: issuedDate,
            method: canonicalPaymentMethod(paymentMethod) as PaymentMethod,
            amount: Number(v.paymentAmount),
          },
          select: { id: true },
        });
        await recordAudit(tx, actor, {
          action: "payment.add",
          entityType: "Payment",
          entityId: payment.id,
          summary: `${actor.name} recorded ${formatLkr(Number(v.paymentAmount))} ${canonicalPaymentMethod(paymentMethod)} on ${invoiceNo}.`,
          after: { amount: Number(v.paymentAmount), method: canonicalPaymentMethod(paymentMethod) },
        });
      }
      const saleTotalForLog = itemsTotal + shippingCharge - discountAmount;
      await recordAudit(tx, actor, {
        action: "sale.create",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: appliedCode
          ? `${actor.name} recorded invoice ${invoiceNo} for ${v.customerName} at ${formatLkr(saleTotalForLog)} with code ${appliedCode}.`
          : `${actor.name} recorded invoice ${invoiceNo} for ${v.customerName} at ${formatLkr(saleTotalForLog)}.`,
        after: {
          invoiceNo,
          total: saleTotalForLog,
          discountAmount,
          discountCode: appliedCode,
        },
      });
    });
  } catch (error) {
    return {
      error: toActionError(
        error,
        "Could not create invoice. Please check the sale details.",
        {
          action: "createSale",
          preOrder: formData.get("preOrder") === "true",
          customerName: v.customerName,
          skus: v.items.map((item) => item.sku),
          discountAmount,
          paymentAmount: v.paymentAmount ?? null,
        },
      ),
    };
  }

  revalidatePath("/sales");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/inventory");
  return { ok: true };
}

