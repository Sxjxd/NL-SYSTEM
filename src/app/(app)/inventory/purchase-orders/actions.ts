"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { formatLkr } from "@/lib/format";
import { prisma, resolveBusinessId } from "@/lib/prisma";
import { toActionError } from "@/lib/errors";
import { lockInvoiceSequence, lockStockParticipants } from "@/lib/locks";
import { formatPoNo, statusAfterReceipt, shippingForReceipt, purchaseOrderMoney } from "@/lib/purchase-orders";
import { fillReservationsFromReceipt, postMovement } from "@/lib/stock-post";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type PoActionState = { ok?: boolean; error?: string; poNumber?: string };

const lineSchema = z.object({
  variantId: z.string().min(1),
  qty: z.coerce.number().int().positive(),
  unitCost: z.coerce.number().int().nonnegative(),
});

function revalidatePo(poNumber?: string) {
  revalidatePath("/inventory/purchase-orders");
  revalidatePath("/inventory");
  revalidatePath("/inventory/receive");
  revalidatePath("/sales/pre-orders");
  if (poNumber) revalidatePath(`/inventory/purchase-orders/${encodeURIComponent(poNumber)}`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function nextPoNumber(tx: any) {
  const businessId = await resolveBusinessId();
  const now = new Date();
  const year = now.getUTCFullYear();
  const key = `purchase:${year}`;
  await lockInvoiceSequence(tx, `${businessId}:${key}`);
  const counter = await tx.counter.upsert({
    where: { businessId_key: { businessId, key } },
    update: { value: { increment: 1 } },
    create: { businessId, key, value: 1 },
    select: { value: true },
  });
  return formatPoNo(now, counter.value);
}

export async function createPurchaseOrder(
  _prev: PoActionState,
  formData: FormData,
): Promise<PoActionState> {
  const actor = await requireCapabilityAction("purchases");
  if (isDenied(actor)) return actor;
  const place = formData.get("intent") === "order";
  let lines: unknown = [];
  const raw = formData.get("lines");
  if (typeof raw === "string") {
    try {
      lines = JSON.parse(raw);
    } catch {
      lines = [];
    }
  }
  const parsed = z
    .object({
      supplierId: z.string().min(1),
      expectedArrival: z.string().optional(),
      shippingCost: z.coerce.number().int().nonnegative().optional(),
      notes: z.string().max(500).optional(),
      lines: z.array(lineSchema).min(1),
    })
    .safeParse({
      supplierId: formData.get("supplierId"),
      expectedArrival: formData.get("expectedArrival") || undefined,
      shippingCost: formData.get("shippingCost") || undefined,
      notes: formData.get("notes") || undefined,
      lines,
    });
  if (!parsed.success) return { error: "Add a supplier and at least one product." };
  if (place && !parsed.data.expectedArrival) {
    return { error: "Add the date you expect the goods." };
  }

  try {
    const businessId = await resolveBusinessId();
    const poNumber = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findFirst({
        where: { id: parsed.data.supplierId, active: true },
        select: { id: true },
      });
      if (!supplier) throw new Error("Choose an active supplier.");
      const variants = await tx.variant.findMany({
        where: { id: { in: parsed.data.lines.map((line) => line.variantId) }, active: true },
        select: { id: true },
      });
      if (variants.length !== new Set(parsed.data.lines.map((line) => line.variantId)).size) {
        throw new Error("One of the products is missing or archived.");
      }
      const number = await nextPoNumber(tx);
      const arrival = parsed.data.expectedArrival
        ? new Date(`${parsed.data.expectedArrival}T00:00:00.000Z`)
        : null;
      const created = await tx.purchaseOrder.create({
        data: {
          businessId,
          poNumber: number,
          supplierId: supplier.id,
          status: place ? "ORDERED" : "DRAFT",
          expectedArrival: arrival,
          orderedAt: place ? new Date() : null,
          shippingCost: parsed.data.shippingCost ?? 0,
          notes: parsed.data.notes?.trim() || null,
          lines: {
            create: parsed.data.lines.map((line) => ({
              businessId,
              variantId: line.variantId,
              qty: line.qty,
              unitCost: line.unitCost,
            })),
          },
        },
        select: { id: true },
      });
      await recordAudit(tx, actor, {
        action: "purchase.create",
        entityType: "PurchaseOrder",
        entityId: created.id,
        summary: `${actor.name} created purchase order ${number}.`,
        after: { poNumber: number, status: place ? "ORDERED" : "DRAFT" },
      });
      return number;
    });
    revalidatePo(poNumber);
    return { ok: true, poNumber };
  } catch (error) {
    return { error: toActionError(error, "Could not save the purchase order.") };
  }
}

export async function setPurchaseOrderStatus(
  _prev: PoActionState,
  formData: FormData,
): Promise<PoActionState> {
  const actor = await requireCapabilityAction("purchases");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      poNumber: z.string().min(1),
      status: z.enum(["ORDERED", "CANCELLED"]),
      expectedArrival: z.string().optional(),
    })
    .safeParse({
      poNumber: formData.get("poNumber"),
      status: formData.get("status"),
      expectedArrival: formData.get("expectedArrival") || undefined,
    });
  if (!parsed.success) return { error: "Could not update this order." };

  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: { poNumber: parsed.data.poNumber },
        include: { lines: true },
      });
      if (!order) throw new Error("Purchase order not found.");
      if (parsed.data.status === "CANCELLED") {
        if (order.lines.some((line) => line.qtyReceived > 0)) {
          throw new Error("Goods have already arrived. This order cannot be cancelled.");
        }
        await tx.purchaseOrder.update({
          where: { id: order.id },
          data: { status: "CANCELLED" },
        });
        await recordAudit(tx, actor, {
          action: "purchase.status",
          entityType: "PurchaseOrder",
          entityId: order.id,
          summary: `${actor.name} marked ${order.poNumber} as cancelled.`,
          before: { status: order.status },
          after: { status: "CANCELLED" },
        });
        return;
      }
      if (order.status !== "DRAFT") throw new Error("This order is already placed.");
      const arrival = parsed.data.expectedArrival
        ? new Date(`${parsed.data.expectedArrival}T00:00:00.000Z`)
        : order.expectedArrival;
      if (!arrival) throw new Error("Add the date you expect the goods.");
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: "ORDERED", orderedAt: new Date(), expectedArrival: arrival },
      });
      await recordAudit(tx, actor, {
        action: "purchase.status",
        entityType: "PurchaseOrder",
        entityId: order.id,
        summary: `${actor.name} marked ${order.poNumber} as ordered.`,
        before: { status: order.status },
        after: { status: parsed.data.status },
      });
    });
    revalidatePo(parsed.data.poNumber);
    return { ok: true };
  } catch (error) {
    return { error: toActionError(error, "Could not update this order.") };
  }
}

export async function receivePurchaseOrder(
  _prev: PoActionState,
  formData: FormData,
): Promise<PoActionState> {
  const actor = await requireCapabilityAction("purchases");
  if (isDenied(actor)) return actor;
  let lines: unknown = [];
  const raw = formData.get("lines");
  if (typeof raw === "string") {
    try {
      lines = JSON.parse(raw);
    } catch {
      lines = [];
    }
  }
  const parsed = z
    .object({
      poNumber: z.string().min(1),
      lines: z.array(z.object({ lineId: z.string().min(1), qty: z.coerce.number().int().nonnegative() })).min(1),
    })
    .safeParse({ poNumber: formData.get("poNumber"), lines });
  if (!parsed.success) return { error: "Enter how many units arrived." };
  const receiving = parsed.data.lines.filter((line) => line.qty > 0);
  if (receiving.length === 0) return { error: "Enter how many units arrived." };

  try {
    const businessId = await resolveBusinessId();
    await prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: { poNumber: parsed.data.poNumber },
        include: { lines: true, supplier: true },
      });
      if (!order) throw new Error("Purchase order not found.");
      if (order.status !== "ORDERED" && order.status !== "PARTLY_RECEIVED") {
        throw new Error("Place the order before receiving goods.");
      }
      await lockStockParticipants(tx, {
        variantIds: receiving
          .map((input) => order.lines.find((row) => row.id === input.lineId)?.variantId)
          .filter((id): id is string => Boolean(id)),
      });
      const goods = order.lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
      const today = new Date();
      for (const input of receiving) {
        const line = order.lines.find((row) => row.id === input.lineId);
        if (!line) throw new Error("That line is not on this order.");
        const remaining = line.qty - line.qtyReceived;
        if (input.qty > remaining) {
          throw new Error(`Only ${remaining} still to arrive on this line.`);
        }
        const extra = shippingForReceipt({
          shippingCost: order.shippingCost,
          poGoodsTotal: goods,
          lineQty: line.qty,
          lineUnitCost: line.unitCost,
          qtyAlreadyReceived: line.qtyReceived,
          qtyNow: input.qty,
        });
        const stockIn = await tx.stockIn.create({
          data: {
            businessId,
            variantId: line.variantId,
            supplierId: order.supplierId,
            supplier: order.supplier.name,
            purchaseOrderLineId: line.id,
            receivedDate: today,
            qty: input.qty,
            unitCost: line.unitCost,
            extraCost: extra > 0 ? extra : null,
            purchaseRef: order.poNumber,
            notes: `Received on ${order.poNumber}`,
          },
          select: { id: true },
        });
        await postMovement(tx, {
          variantId: line.variantId,
          type: "RECEIPT",
          qtyDelta: input.qty,
          stockInId: stockIn.id,
          occurredAt: today,
          note: `Receipt ${order.poNumber}`,
        });
        await fillReservationsFromReceipt(tx, {
          variantId: line.variantId,
          receivedQty: input.qty,
          stockInId: stockIn.id,
          note: `Filled from ${order.poNumber}`,
        });
        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { qtyReceived: line.qtyReceived + input.qty },
        });
        const variant = await tx.variant.findFirst({
          where: { id: line.variantId },
          select: { sku: true },
        });
        await recordAudit(tx, actor, {
          action: "purchase.receive",
          entityType: "StockIn",
          entityId: stockIn.id,
          summary: `${actor.name} received ${input.qty} of ${variant?.sku ?? "a product"} on ${order.poNumber}.`,
          after: { sku: variant?.sku ?? "", qty: input.qty, unitCost: line.unitCost },
        });
        line.qtyReceived += input.qty;
      }
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: statusAfterReceipt(order.lines) },
      });
    });
    revalidatePo(parsed.data.poNumber);
    return { ok: true };
  } catch (error) {
    return { error: toActionError(error, "Could not receive these goods.") };
  }
}

export async function addSupplierPayment(
  _prev: PoActionState,
  formData: FormData,
): Promise<PoActionState> {
  const actor = await requireCapabilityAction("purchases");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      poNumber: z.string().min(1),
      amount: z.coerce.number().int().positive(),
      method: z.enum(["BANK", "CASH", "CARD"]),
      date: z.string().min(1),
      reference: z.string().max(80).optional(),
    })
    .safeParse({
      poNumber: formData.get("poNumber"),
      amount: formData.get("amount"),
      method: formData.get("method"),
      date: formData.get("date"),
      reference: formData.get("reference") || undefined,
    });
  if (!parsed.success) return { error: "Enter the amount and how you paid." };

  try {
    const businessId = await resolveBusinessId();
    await prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: { poNumber: parsed.data.poNumber },
        include: { lines: true, payments: true },
      });
      if (!order) throw new Error("Purchase order not found.");
      if (order.status === "CANCELLED" || order.status === "DRAFT") {
        throw new Error("Place the order before recording a supplier payment.");
      }
      const money = purchaseOrderMoney(order);
      if (parsed.data.amount > money.balance) {
        throw new Error(`That is more than the ${money.balance} LKR still owed.`);
      }
      const payment = await tx.supplierPayment.create({
        data: {
          businessId,
          purchaseOrderId: order.id,
          amount: parsed.data.amount,
          method: parsed.data.method,
          date: new Date(`${parsed.data.date}T00:00:00.000Z`),
          reference: parsed.data.reference?.trim() || null,
        },
        select: { id: true },
      });
      await recordAudit(tx, actor, {
        action: "supplierPayment.add",
        entityType: "SupplierPayment",
        entityId: payment.id,
        summary: `${actor.name} recorded ${formatLkr(parsed.data.amount)} on ${order.poNumber}.`,
        after: { amount: parsed.data.amount, method: parsed.data.method },
      });
    });
    revalidatePo(parsed.data.poNumber);
    return { ok: true };
  } catch (error) {
    return { error: toActionError(error, "Could not record the payment.") };
  }
}

export async function voidSupplierPayment(
  _prev: PoActionState,
  formData: FormData,
): Promise<PoActionState> {
  const actor = await requireCapabilityAction("purchases");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({ poNumber: z.string().min(1), paymentId: z.string().min(1) })
    .safeParse({ poNumber: formData.get("poNumber"), paymentId: formData.get("paymentId") });
  if (!parsed.success) return { error: "Payment not found." };
  try {
    const payment = await prisma.supplierPayment.findFirst({
      where: { id: parsed.data.paymentId, purchaseOrder: { poNumber: parsed.data.poNumber } },
    });
    if (!payment) return { error: "Payment not found." };
    if (payment.voidedAt) return { error: "This payment is already removed." };
    await prisma.$transaction(async (tx) => {
      await tx.supplierPayment.update({
        where: { id: payment.id },
        data: { voidedAt: new Date() },
      });
      await recordAudit(tx, actor, {
        action: "supplierPayment.remove",
        entityType: "SupplierPayment",
        entityId: payment.id,
        summary: `${actor.name} removed ${formatLkr(payment.amount)} from ${parsed.data.poNumber}.`,
        after: { voided: true },
      });
    });
    revalidatePo(parsed.data.poNumber);
    return { ok: true };
  } catch (error) {
    return { error: toActionError(error, "Could not remove the payment.") };
  }
}
