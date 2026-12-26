"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { resolveDiscountCode } from "@/lib/discount-apply";
import { formatLkr } from "@/lib/format";
import { prisma, resolveBusinessId } from "@/lib/prisma";
import { effectiveUnitCost } from "@/lib/costing";
import { toActionError } from "@/lib/errors";
import { invoiceFinancials, invoiceFinancialsFromRecord, sumActivePayments } from "@/lib/invoices";
import { toReturnRecordInput } from "@/lib/invoice-queries";
import { lockStockParticipants } from "@/lib/locks";
import { resolveCustomer } from "@/lib/resolve-customer";
import {
  onHandQty,
  postMovement,
  postSaleOrReservation,
  reverseItemMovements,
} from "@/lib/stock-post";
import { canonicalPaymentMethod, paymentMethodValues } from "@/lib/payment-methods";
import { parseSalesChannel } from "@/lib/sales-channel";
import { reissueStockError } from "@/lib/reissue-stock";
import { availableReturnQty } from "@/lib/returns";
import { PaymentMethod } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type PaymentActionState = {
  ok?: boolean;
  error?: string;
};

export type InvoiceActionState = {
  ok?: boolean;
  error?: string;
};

export type ReturnActionState = {
  ok?: boolean;
  error?: string;
};

const paymentMethods = paymentMethodValues;

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (value == null ? "" : value),
    z.string().max(max).optional().or(z.literal("")),
  );

const optionalMoney = (schema: z.ZodType<number>) =>
  z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    schema.optional(),
  );

const invoiceItemSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(1).max(50),
  qty: z.coerce.number().int().positive(),
  unitPrice: z.coerce.number().int().nonnegative(),
});

const updateInvoiceSchema = z.object({
  invoiceNo: z.string().min(1),
  date: z.string().min(1),
  customerName: z.string().min(1).max(80),
  customerPhone: optionalText(40),
  customerInstagram: optionalText(60),
  customerAddress: optionalText(240),
  shippingCharge: optionalMoney(z.coerce.number().int().nonnegative()),
  discountAmount: optionalMoney(z.coerce.number().int().nonnegative()),
  discountCode: optionalText(40),
  preferredPaymentMethod: z.enum(paymentMethods),
  salesChannel: z.string().optional(),
  items: z.array(invoiceItemSchema).min(1),
  notes: optionalText(500),
});

const paymentIdSchema = z.object({
  invoiceNo: z.string().min(1),
  paymentId: z.string().min(1),
});

const addPaymentSchema = z.object({
  invoiceNo: z.string().min(1),
  date: z.string().min(1),
  method: z.enum(paymentMethods),
  amount: z.coerce.number().int().positive(),
  reference: z.string().max(80).optional().or(z.literal("")),
});

const updatePaymentSchema = addPaymentSchema.extend({
  paymentId: z.string().min(1),
});

function invoiceLookup(invoiceNo: string) {
  const invoiceParam = invoiceNo.replace("#", "");
  return {
    invoiceParam,
    where: {
      OR: [{ invoiceNo: invoiceParam }, { invoiceNo: `#${invoiceParam}` }],
    },
  };
}

const variantStockInclude = {
  stockIns: true,
  adjustments: true,
  invoiceItems: { include: { invoice: { select: { status: true } } } },
} as const;

function revalidateInvoicePaths(invoiceParam: string) {
  revalidatePath(`/sales/${encodeURIComponent(invoiceParam)}`);
  revalidatePath("/sales");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/insights");
  revalidatePath("/reports");
  revalidatePath("/customers");
}

export async function addPayment(
  _prevState: PaymentActionState,
  formData: FormData,
): Promise<PaymentActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = addPaymentSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    date: formData.get("date"),
    method: formData.get("method"),
    amount: formData.get("amount"),
    reference: formData.get("reference"),
  });
  if (!parsed.success) return { error: "Please enter a valid payment." };

  const v = parsed.data;
  const { invoiceParam, where } = invoiceLookup(v.invoiceNo);

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({ where, select: { id: true } });
      if (!peek) throw new Error("Invoice not found.");
      await lockStockParticipants(tx, { invoiceId: peek.id, variantIds: [] });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          items: true,
          payments: true,
          returnRecords: { include: { items: true } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status !== "ISSUED") {
        throw new Error("Payments can only be added to issued invoices.");
      }

      const returnRecords = toReturnRecordInput(invoice.returnRecords);
      const financials = invoiceFinancialsFromRecord({
        ...invoice,
        returnRecords,
      });
      const balance = Math.max(0, financials.balance);
      if (v.amount > balance) {
        throw new Error(`Payment exceeds remaining balance (${balance} LKR).`);
      }

      const payment = await tx.payment.create({
        data: {
          businessId: await resolveBusinessId(),
          invoiceId: invoice.id,
          date: new Date(v.date),
          method: canonicalPaymentMethod(v.method) as PaymentMethod,
          amount: v.amount,
          reference: v.reference?.trim() || null,
        },
        select: { id: true },
      });
      await recordAudit(tx, actor, {
        action: "payment.add",
        entityType: "Payment",
        entityId: payment.id,
        summary: `${actor.name} recorded ${formatLkr(v.amount)} ${canonicalPaymentMethod(v.method)} on ${invoice.invoiceNo}.`,
        after: { amount: v.amount, method: canonicalPaymentMethod(v.method) },
      });
    });
  } catch (error) {
    return { error: toActionError(error, "Could not add payment. Please try again.") };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

const statusSchema = z.object({
  invoiceNo: z.string().min(1),
  status: z.enum(["ISSUED", "CANCELLED", "RETURNED"]),
});

export async function setInvoiceStatus(
  _prevState: ReturnActionState,
  formData: FormData,
): Promise<ReturnActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = statusSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    status: formData.get("status"),
  });
  if (!parsed.success) return { error: "Invalid status input." };

  const { invoiceParam, where } = invoiceLookup(parsed.data.invoiceNo);

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({
        where,
        select: { id: true, items: { select: { variantId: true } } },
      });
      if (!peek) throw new Error("Invoice not found.");
      await lockStockParticipants(tx, {
        invoiceId: peek.id,
        variantIds: peek.items.map((item) => item.variantId),
      });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          items: { include: { variant: true } },
          returnRecords: { include: { items: true } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");

      if (invoice.status === "RETURNED" && parsed.data.status === "ISSUED") {
        throw new Error(
          "Returned invoices cannot be re-issued from here. Create a new sale instead.",
        );
      }

      if (parsed.data.status === "RETURNED" && invoice.status === "ISSUED") {
        const returnRecords = toReturnRecordInput(invoice.returnRecords);
        for (const item of invoice.items) {
          const qty = availableReturnQty(item.id, item.qty, returnRecords);
          if (qty > 0) {
            await postMovement(tx, {
              variantId: item.variantId,
              type: "RETURN",
              qtyDelta: qty,
              invoiceItemId: item.id,
              note: `Full return of ${invoice.invoiceNo}`,
            });
          }
          const reservedRows = await tx.inventoryMovement.findMany({
            where: { invoiceItemId: item.id },
            select: { reservedDelta: true },
          });
          const reserved = reservedRows.reduce(
            (sum: number, row: { reservedDelta: number }) => sum + row.reservedDelta,
            0,
          );
          if (reserved > 0) {
            await postMovement(tx, {
              variantId: item.variantId,
              type: "RELEASE",
              reservedDelta: -reserved,
              invoiceItemId: item.id,
              note: `Full return of ${invoice.invoiceNo}`,
            });
          }
        }

        const businessId = await resolveBusinessId();
        const lines = invoice.items.flatMap((item) => {
          const qty = availableReturnQty(item.id, item.qty, returnRecords);
          if (qty <= 0) return [];
          return [{
            businessId,
            invoiceItemId: item.id,
            qty,
            restock: true,
          }];
        });

        if (lines.length > 0) {
          await tx.returnRecord.create({
            data: {
              businessId,
              invoiceId: invoice.id,
              date: new Date(),
              notes: "Full invoice marked as returned",
              items: { create: lines },
            },
          });
        }
      }

      if (parsed.data.status === "CANCELLED" && invoice.status !== "CANCELLED") {
        for (const item of invoice.items) {
          await reverseItemMovements(tx, item.id, `Invoice ${invoice.invoiceNo} voided`);
        }
      }

      if (parsed.data.status === "ISSUED" && invoice.status === "CANCELLED") {
        if (!invoice.isPreOrder) {
          const requestedByVariant = new Map<string, { sku: string; qty: number }>();
          for (const item of invoice.items) {
            const current = requestedByVariant.get(item.variantId) ?? {
              sku: item.variant.sku,
              qty: 0,
            };
            current.qty += item.qty;
            requestedByVariant.set(item.variantId, current);
          }
          for (const [variantId, requested] of requestedByVariant) {
            const onHand = await onHandQty(tx, variantId);
            const shortage = reissueStockError({
              sku: requested.sku,
              requested: requested.qty,
              onHand,
              isPreOrder: false,
            });
            if (shortage) throw new Error(shortage);
          }
        }
        for (const item of invoice.items) {
          await postSaleOrReservation(
            tx,
            item,
            invoice.isPreOrder,
            `Invoice ${invoice.invoiceNo} re-issued`,
          );
        }
      }

      if (parsed.data.status === "CANCELLED") {
        if (invoice.returnRecords.length > 0) {
          throw new Error(
            "This invoice has returns. Voiding would leave restocked inventory incorrect. Keep it as-is, or reverse returns first.",
          );
        }
        const paid = await tx.payment.aggregate({
          where: { invoiceId: invoice.id, voidedAt: null },
          _sum: { amount: true },
        });
        const refunded = invoice.returnRecords.reduce(
          (sum, record) => sum + record.refundAmount,
          0,
        );
        const paidTotal = paid._sum.amount ?? 0;
        if (paidTotal > refunded) {
          throw new Error(
            `This invoice has ${paidTotal - refunded} LKR still collected. Record a refund on the Returns tab before voiding, or use Returns to cancel the sale.`,
          );
        }
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: parsed.data.status },
      });
      await recordAudit(tx, actor, {
        action: parsed.data.status === "CANCELLED" ? "sale.void" : "sale.update",
        entityType: "Invoice",
        entityId: invoice.id,
        summary:
          parsed.data.status === "CANCELLED"
            ? `${actor.name} voided invoice ${invoice.invoiceNo}.`
            : `${actor.name} set invoice ${invoice.invoiceNo} to ${parsed.data.status}.`,
        before: { status: invoice.status },
        after: { status: parsed.data.status },
      });
    });
  } catch (error) {
    return {
      error: toActionError(error, "Could not update invoice status."),
    };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

export async function voidInvoice(
  _prevState: ReturnActionState,
  formData: FormData,
): Promise<ReturnActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = statusSchema.pick({ invoiceNo: true }).safeParse({
    invoiceNo: formData.get("invoiceNo"),
  });
  if (!parsed.success) return { error: "Invalid invoice." };

  const { invoiceParam, where } = invoiceLookup(parsed.data.invoiceNo);

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({
        where,
        select: { id: true, items: { select: { variantId: true } } },
      });
      if (!peek) throw new Error("Invoice not found.");
      await lockStockParticipants(tx, {
        invoiceId: peek.id,
        variantIds: peek.items.map((item) => item.variantId),
      });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          payments: true,
          returnRecords: true,
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status === "CANCELLED") {
        throw new Error("Invoice is already void.");
      }
      if (invoice.returnRecords.length > 0) {
        throw new Error(
          "This invoice has returns. Voiding would leave restocked inventory incorrect. Use the Returns tab instead.",
        );
      }
      const paid = sumActivePayments(invoice.payments);
      const refunded = invoice.returnRecords.reduce(
        (sum, record) => sum + record.refundAmount,
        0,
      );
      if (paid > refunded) {
        throw new Error(
          `This invoice has ${paid - refunded} LKR still collected. Record a refund on the Returns tab before voiding.`,
        );
      }

      const voidItems = await tx.invoiceItem.findMany({
        where: { invoiceId: invoice.id },
        select: { id: true },
      });
      for (const item of voidItems) {
        await reverseItemMovements(tx, item.id, `Invoice ${invoice.invoiceNo} voided`);
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "CANCELLED" },
      });
      await recordAudit(tx, actor, {
        action: "sale.void",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: `${actor.name} voided invoice ${invoice.invoiceNo}.`,
        before: { status: invoice.status },
        after: { status: "CANCELLED" },
      });
    });
  } catch (error) {
    return {
      error:
        toActionError(error, "Could not void invoice."),
    };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

export async function updateInvoice(
  _prevState: InvoiceActionState,
  formData: FormData,
): Promise<InvoiceActionState> {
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

  const parsed = updateInvoiceSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    date: formData.get("date"),
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
    customerInstagram: formData.get("customerInstagram"),
    customerAddress: formData.get("customerAddress"),
    shippingCharge: formData.get("shippingCharge"),
    discountAmount: formData.get("discountAmount"),
    discountCode: formData.get("discountCode"),
    preferredPaymentMethod: formData.get("preferredPaymentMethod"),
    salesChannel: formData.get("salesChannel") || undefined,
    notes: formData.get("notes"),
    items,
  });
  if (!parsed.success) {
    return { error: "Please complete the invoice before saving." };
  }

  const v = parsed.data;
  const { invoiceParam, where } = invoiceLookup(v.invoiceNo);
  const issuedDate = new Date(v.date);
  const shippingCharge = Number.isFinite(v.shippingCharge as number)
    ? Number(v.shippingCharge)
    : 0;
  let discountAmount = Number.isFinite(v.discountAmount as number)
    ? Number(v.discountAmount)
    : 0;
  const discountCodeInput = (v.discountCode ?? "").trim();
  if (discountCodeInput && discountAmount > 0) {
    return { error: "Use a discount code or an amount, not both." };
  }
  const itemsTotal = v.items.reduce(
    (sum, item) => sum + item.qty * item.unitPrice,
    0,
  );
  if (!discountCodeInput && discountAmount > itemsTotal + shippingCharge) {
    return { error: "Discount cannot exceed the item total plus shipping." };
  }
  let appliedCode: string | null = null;
  let catalogDiscountId: string | null = null;

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({
        where,
        select: { id: true, items: { select: { variantId: true } } },
      });
      if (!peek) throw new Error("Invoice not found.");

      const skus = [...new Set(v.items.map((item) => item.sku.trim()))];
      const skuRows = await tx.variant.findMany({
        where: { sku: { in: skus }, active: true },
        select: { id: true, sku: true, productId: true },
      });
      if (skuRows.length !== skus.length) {
        const found = new Set(skuRows.map((row) => row.sku));
        const missing = skus.find((sku) => !found.has(sku));
        throw new Error(`Unknown or archived SKU: ${missing ?? skus[0]}`);
      }

      await lockStockParticipants(tx, {
        invoiceId: peek.id,
        variantIds: [
          ...peek.items.map((item) => item.variantId),
          ...skuRows.map((row) => row.id),
        ],
      });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          items: { include: { variant: true } },
          payments: true,
          returnRecords: { include: { items: true } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status === "CANCELLED") {
        throw new Error("Voided invoices cannot be edited. Restore to issued first.");
      }
      if (invoice.status === "RETURNED") {
        throw new Error("Returned invoices cannot be edited.");
      }
      if (invoice.returnRecords.length > 0) {
        throw new Error(
          "Invoices with returns cannot be rewritten here. Use the Returns tab for exchanges.",
        );
      }

      if (discountCodeInput) {
        const productBySku = new Map(skuRows.map((row) => [row.sku, row.productId]));
        const quote = await resolveDiscountCode(
          tx,
          discountCodeInput,
          v.items.map((item) => ({
            productId: productBySku.get(item.sku.trim()) ?? "",
            qty: item.qty,
            unitPrice: item.unitPrice,
          })),
        );
        if ("error" in quote) throw new Error(quote.error);
        discountAmount = quote.discountAmount;
        appliedCode = quote.discountCode;
        catalogDiscountId = quote.catalogDiscountId;
      }
      const newTotal = itemsTotal + shippingCharge - discountAmount;
      const paid = sumActivePayments(invoice.payments);
      if (paid > newTotal) {
        throw new Error(
          "Payments already collected exceed the new total. Adjust payments first.",
        );
      }

      const customer = await resolveCustomer(tx, {
        customerId: typeof formData.get("customerId") === "string" ? String(formData.get("customerId")) : null,
        name: v.customerName,
        phone: v.customerPhone,
        instagramHandle: v.customerInstagram,
        address: v.customerAddress,
      });

      for (const item of invoice.items) {
        await reverseItemMovements(tx, item.id, `Invoice ${invoice.invoiceNo} edited`);
      }

      const variants = await tx.variant.findMany({
        where: { id: { in: skuRows.map((row) => row.id) }, active: true },
        include: variantStockInclude,
      });
      const bySku = new Map(variants.map((variant) => [variant.sku, variant]));
      for (const sku of skus) {
        if (!bySku.get(sku)) throw new Error(`Unknown or archived SKU: ${sku}`);
      }

      const requestedQty = new Map<string, number>();
      for (const item of v.items) {
        const sku = item.sku.trim();
        requestedQty.set(sku, (requestedQty.get(sku) ?? 0) + item.qty);
      }

      if (!invoice.isPreOrder) {
        for (const [sku, requested] of requestedQty) {
          const variant = bySku.get(sku);
          if (!variant) throw new Error(`Unknown or archived SKU: ${sku}`);
          const available = await onHandQty(tx, variant.id);
          if (requested > available) {
            throw new Error(
              `${sku} has only ${available} on hand. Requested ${requested}.`,
            );
          }
        }
      }

      const existingById = new Map(invoice.items.map((item) => [item.id, item]));
      const lineBusinessId = await resolveBusinessId();
      const itemCreates = v.items.map((item) => {
        const variant = bySku.get(item.sku.trim())!;
        const existing = item.id ? existingById.get(item.id) : null;
        const latestStockIn =
          variant.stockIns.length === 0
            ? null
            : [...variant.stockIns].sort(
                (a, b) => b.receivedDate.getTime() - a.receivedDate.getTime(),
              )[0]!;

        return {
          businessId: lineBusinessId,
          variantId: variant.id,
          qty: item.qty,
          unitPrice: item.unitPrice,
          unitCostAtSale:
            existing && existing.variantId === variant.id
              ? existing.unitCostAtSale
              : latestStockIn
                ? effectiveUnitCost({
                    qty: latestStockIn.qty,
                    unitCost: latestStockIn.unitCost,
                    extraCost: latestStockIn.extraCost ?? null,
                  })
                : 0,
        };
      });

      const updated = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          issuedDate,
          customerId: customer.id,
          shippingCharge,
          discountAmount,
          discountCode: appliedCode,
          catalogDiscountId,
          preferredPaymentMethod: canonicalPaymentMethod(v.preferredPaymentMethod) as PaymentMethod,
          salesChannel: parseSalesChannel(v.salesChannel),
          notes: v.notes?.trim() || null,
          items: {
            deleteMany: {},
            create: itemCreates,
          },
        },
        include: { items: { select: { id: true, variantId: true, qty: true } } },
      });
      for (const item of updated.items) {
        await postSaleOrReservation(
          tx,
          item,
          invoice.isPreOrder,
          invoice.isPreOrder
            ? `Pre-order ${invoice.invoiceNo}`
            : `Sale ${invoice.invoiceNo}`,
        );
      }
      await recordAudit(tx, actor, {
        action: "sale.update",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: appliedCode
          ? `${actor.name} updated invoice ${invoice.invoiceNo} to ${formatLkr(newTotal)} with code ${appliedCode}.`
          : `${actor.name} updated invoice ${invoice.invoiceNo} to ${formatLkr(newTotal)}.`,
        before: { discountAmount: invoice.discountAmount, discountCode: invoice.discountCode },
        after: { discountAmount, discountCode: appliedCode, total: newTotal },
      });
    });
  } catch (error) {
    return {
      error:
        toActionError(error, "Could not update invoice. Please check the details."),
    };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

export async function updatePayment(
  _prevState: PaymentActionState,
  formData: FormData,
): Promise<PaymentActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = updatePaymentSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    paymentId: formData.get("paymentId"),
    date: formData.get("date"),
    method: formData.get("method"),
    amount: formData.get("amount"),
    reference: formData.get("reference"),
  });
  if (!parsed.success) return { error: "Please enter valid payment details." };

  const v = parsed.data;
  const { invoiceParam, where } = invoiceLookup(v.invoiceNo);

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({ where, select: { id: true } });
      if (!peek) throw new Error("Invoice not found.");
      await lockStockParticipants(tx, { invoiceId: peek.id, variantIds: [] });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          items: true,
          payments: true,
          returnRecords: { include: { items: true } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status !== "ISSUED") {
        throw new Error("Payments can only be edited on issued invoices.");
      }
      const target = invoice.payments.find((payment) => payment.id === v.paymentId);
      if (!target) throw new Error("Payment not found.");
      if (target.voidedAt) throw new Error("Removed payments cannot be edited.");

      const returnRecords = toReturnRecordInput(invoice.returnRecords);
      const financials = invoiceFinancialsFromRecord({
        ...invoice,
        payments: invoice.payments.filter((payment) => payment.id !== v.paymentId),
        returnRecords,
      });
      const maxCollectable = Math.max(0, financials.balance);
      if (v.amount > maxCollectable) {
        throw new Error(
          `Payment total cannot exceed remaining balance (${maxCollectable} LKR).`,
        );
      }

      await tx.payment.update({
        where: { id: v.paymentId },
        data: {
          date: new Date(v.date),
          method: canonicalPaymentMethod(v.method) as PaymentMethod,
          amount: v.amount,
          reference: v.reference?.trim() || null,
        },
      });
      await recordAudit(tx, actor, {
        action: "payment.update",
        entityType: "Payment",
        entityId: v.paymentId,
        summary: `${actor.name} updated a payment on ${invoice.invoiceNo} to ${formatLkr(v.amount)}.`,
        before: { amount: target.amount, method: target.method },
        after: { amount: v.amount, method: canonicalPaymentMethod(v.method) },
      });
    });
  } catch (error) {
    return { error: toActionError(error, "Could not update payment. Please try again.") };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

export async function deletePayment(
  _prevState: PaymentActionState,
  formData: FormData,
): Promise<PaymentActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = paymentIdSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    paymentId: formData.get("paymentId"),
  });
  if (!parsed.success) {
    return { error: "Invalid payment." };
  }

  try {
    const { invoiceParam, where } = invoiceLookup(parsed.data.invoiceNo);
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where,
        select: {
          id: true,
          invoiceNo: true,
          status: true,
          payments: { where: { id: parsed.data.paymentId } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status !== "ISSUED") {
        throw new Error("Payments can only be removed from issued invoices.");
      }
      const payment = invoice.payments[0];
      if (!payment) throw new Error("Payment not found.");
      if (payment.voidedAt) throw new Error("Payment is already removed.");
      await lockStockParticipants(tx, { invoiceId: invoice.id, variantIds: [] });
      await tx.payment.update({
        where: { id: payment.id },
        data: { voidedAt: new Date() },
      });
      await recordAudit(tx, actor, {
        action: "payment.remove",
        entityType: "Payment",
        entityId: payment.id,
        summary: `${actor.name} removed ${formatLkr(payment.amount)} from ${invoice.invoiceNo}.`,
        after: { amount: payment.amount, voided: true },
      });
    });
    revalidateInvoicePaths(invoiceParam);
  } catch (error) {
    return {
      error: toActionError(error, "Could not remove payment. Please try again."),
    };
  }

  return { ok: true };
}

const returnLineSchema = z.object({
  invoiceItemId: z.string().min(1),
  qty: z.coerce.number().int().positive(),
  restock: z.boolean(),
});

const exchangeLineSchema = z.object({
  sku: z.string().min(1).max(50),
  qty: z.coerce.number().int().positive(),
  unitPrice: z.coerce.number().int().nonnegative(),
});

const processReturnSchema = z.object({
  invoiceNo: z.string().min(1),
  date: z.string().min(1),
  notes: optionalText(500),
  returns: z.array(returnLineSchema).min(1),
  exchanges: z.array(exchangeLineSchema).default([]),
  refundAmount: z.coerce.number().int().nonnegative().optional(),
  refundMethod: z.enum(paymentMethods).optional(),
  refundReference: optionalText(80),
});

export async function processReturn(
  _prevState: ReturnActionState,
  formData: FormData,
): Promise<ReturnActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const rawReturns = formData.get("returns");
  const rawExchanges = formData.get("exchanges");
  let returns: unknown = [];
  let exchanges: unknown = [];
  if (typeof rawReturns === "string") {
    try {
      returns = JSON.parse(rawReturns);
    } catch {
      returns = [];
    }
  }
  if (typeof rawExchanges === "string") {
    try {
      exchanges = JSON.parse(rawExchanges);
    } catch {
      exchanges = [];
    }
  }

  const parsed = processReturnSchema.safeParse({
    invoiceNo: formData.get("invoiceNo"),
    date: formData.get("date"),
    notes: formData.get("notes"),
    returns,
    exchanges,
    refundAmount: formData.get("refundAmount"),
    refundMethod: formData.get("refundMethod"),
    refundReference: formData.get("refundReference"),
  });
  if (!parsed.success) {
    return { error: "Please complete the return details before saving." };
  }

  const v = parsed.data;
  const refundAmount = Number.isFinite(v.refundAmount as number)
    ? Number(v.refundAmount)
    : 0;
  const { invoiceParam, where } = invoiceLookup(v.invoiceNo);

  try {
    await prisma.$transaction(async (tx) => {
      const peek = await tx.invoice.findFirst({
        where,
        select: { id: true, items: { select: { variantId: true } } },
      });
      if (!peek) throw new Error("Invoice not found.");

      const exchangeSkus = [...new Set(v.exchanges.map((line) => line.sku.trim()))];
      const exchangeIds =
        exchangeSkus.length === 0
          ? []
          : await tx.variant.findMany({
              where: { sku: { in: exchangeSkus }, active: true },
              select: { id: true, sku: true },
            });
      if (exchangeIds.length !== exchangeSkus.length) {
        const found = new Set(exchangeIds.map((row) => row.sku));
        const missing = exchangeSkus.find((sku) => !found.has(sku));
        throw new Error(`Unknown or archived SKU: ${missing ?? exchangeSkus[0]}`);
      }

      await lockStockParticipants(tx, {
        invoiceId: peek.id,
        variantIds: [
          ...peek.items.map((item) => item.variantId),
          ...exchangeIds.map((row) => row.id),
        ],
      });

      const invoice = await tx.invoice.findFirst({
        where: { id: peek.id },
        include: {
          items: { include: { variant: true } },
          payments: true,
          returnRecords: { include: { items: true } },
        },
      });
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.status !== "ISSUED") {
        throw new Error("Returns can only be processed on issued invoices.");
      }

      const returnRecords = toReturnRecordInput(invoice.returnRecords);
      const itemById = new Map(invoice.items.map((item) => [item.id, item]));

      for (const line of v.returns) {
        const item = itemById.get(line.invoiceItemId);
        if (!item) throw new Error("Return line does not match this invoice.");
        const available = availableReturnQty(
          line.invoiceItemId,
          item.qty,
          returnRecords,
        );
        if (line.qty > available) {
          throw new Error(
            `${item.variant.sku}: only ${available} can still be returned.`,
          );
        }
      }

      const exchangeVariants =
        exchangeIds.length === 0
          ? []
          : await tx.variant.findMany({
              where: { id: { in: exchangeIds.map((row) => row.id) }, active: true },
              include: variantStockInclude,
            });
      const bySku = new Map(exchangeVariants.map((variant) => [variant.sku, variant]));
      for (const sku of exchangeSkus) {
        if (!bySku.get(sku)) throw new Error(`Unknown or archived SKU: ${sku}`);
      }

      const exchangeQty = new Map<string, number>();
      for (const line of v.exchanges) {
        const sku = line.sku.trim();
        exchangeQty.set(sku, (exchangeQty.get(sku) ?? 0) + line.qty);
      }
      const pendingRestockBySku = new Map<string, number>();
      for (const line of v.returns) {
        if (!line.restock) continue;
        const item = itemById.get(line.invoiceItemId);
        if (!item) continue;
        const sku = item.variant.sku;
        pendingRestockBySku.set(
          sku,
          (pendingRestockBySku.get(sku) ?? 0) + line.qty,
        );
      }
      for (const [sku, requested] of exchangeQty) {
        const variant = bySku.get(sku)!;
        const available =
          (await onHandQty(tx, variant.id)) + (pendingRestockBySku.get(sku) ?? 0);
        if (requested > available) {
          throw new Error(
            `${sku} has only ${available} in stock for exchange.`,
          );
        }
      }

      if (refundAmount > 0 && !v.refundMethod) {
        throw new Error("Select a refund method when recording a refund amount.");
      }

      const paid = sumActivePayments(invoice.payments);
      const alreadyRefunded = returnRecords.reduce(
        (sum, record) => sum + record.refundAmount,
        0,
      );
      const refundable = Math.max(0, paid - alreadyRefunded);
      if (refundAmount > refundable) {
        throw new Error(
          `Refund cannot exceed unrefunded payments (${refundable} LKR remaining).`,
        );
      }

      const returnBusinessId = await resolveBusinessId();
      const returnRecord = await tx.returnRecord.create({
        data: {
          businessId: returnBusinessId,
          invoiceId: invoice.id,
          date: new Date(v.date),
          notes: v.notes?.trim() || null,
          refundAmount,
          refundMethod:
            refundAmount > 0 && v.refundMethod
              ? (canonicalPaymentMethod(v.refundMethod) as PaymentMethod)
              : null,
          refundReference:
            refundAmount > 0 ? v.refundReference?.trim() || null : null,
          items: {
            create: v.returns.map((line) => ({
              businessId: returnBusinessId,
              invoiceItemId: line.invoiceItemId,
              qty: line.qty,
              restock: line.restock,
            })),
          },
        },
        include: { items: true },
      });

      for (const returnItem of returnRecord.items) {
        const invoiceItem = itemById.get(returnItem.invoiceItemId);
        if (!invoiceItem || !returnItem.restock) continue;
        await postMovement(tx, {
          variantId: invoiceItem.variantId,
          type: "RETURN",
          qtyDelta: returnItem.qty,
          invoiceItemId: invoiceItem.id,
          returnItemId: returnItem.id,
          note: `Return on ${invoice.invoiceNo}`,
        });
      }

      for (const line of v.exchanges) {
        const variant = bySku.get(line.sku.trim())!;
        const latestStockIn =
          variant.stockIns.length === 0
            ? null
            : [...variant.stockIns].sort(
                (a, b) => b.receivedDate.getTime() - a.receivedDate.getTime(),
              )[0]!;
        const unitCostAtSale = latestStockIn
          ? effectiveUnitCost({
              qty: latestStockIn.qty,
              unitCost: latestStockIn.unitCost,
              extraCost: latestStockIn.extraCost ?? null,
            })
          : 0;

        const newItem = await tx.invoiceItem.create({
          data: {
            businessId: await resolveBusinessId(),
            invoiceId: invoice.id,
            variantId: variant.id,
            qty: line.qty,
            unitPrice: line.unitPrice,
            unitCostAtSale,
          },
        });

        await tx.exchangeItem.create({
          data: {
            businessId: await resolveBusinessId(),
            returnId: returnRecord.id,
            invoiceItemId: newItem.id,
            variantId: variant.id,
            qty: line.qty,
            unitPrice: line.unitPrice,
            unitCostAtSale,
          },
        });
        await postSaleOrReservation(
          tx,
          newItem,
          false,
          `Exchange on ${invoice.invoiceNo}`,
        );
      }

      const [allItems, allReturnRecords] = await Promise.all([
        tx.invoiceItem.findMany({ where: { invoiceId: invoice.id } }),
        tx.returnRecord.findMany({
          where: { invoiceId: invoice.id },
          include: { items: true },
        }),
      ]);

      const projected = invoiceFinancials({
        status: invoice.status,
        shippingCharge: invoice.shippingCharge,
        discountAmount: invoice.discountAmount,
        items: allItems,
        payments: invoice.payments,
        returnRecords: toReturnRecordInput(allReturnRecords),
      });

      const netCollected = projected.paid - projected.refunded;
      if (netCollected > projected.revenue) {
        throw new Error(
          "Payments already collected exceed the invoice total after this return/exchange. Record a refund or adjust payments first.",
        );
      }
      if (netCollected < 0) {
        throw new Error(
          "Refund would exceed payments collected on this invoice.",
        );
      }
      const returnedQty = v.returns.reduce((sum, line) => sum + line.qty, 0);
      await recordAudit(tx, actor, {
        action: "sale.return",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: `${actor.name} returned ${returnedQty} on ${invoice.invoiceNo} and refunded ${formatLkr(refundAmount)}.`,
        after: { qty: returnedQty, refundAmount },
      });
    });
  } catch (error) {
    return {
      error:
        toActionError(error, "Could not process return. Please check the details."),
    };
  }

  revalidateInvoicePaths(invoiceParam);
  return { ok: true };
}

