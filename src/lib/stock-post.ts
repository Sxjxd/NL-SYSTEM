import type { StockMovementType } from "@prisma/client";
import { resolveBusinessId } from "@/lib/prisma";
import {
  openReservationsFromMovements,
  planReceiptFulfillment,
  stockPosition,
} from "@/lib/stock-ledger";

// The interactive transaction client is an extended Prisma client. Structural
// calls keep this helper usable without threading that generated type around.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const locationCache = new Map<string, string>();

export async function defaultLocationId(tx: Db) {
  const businessId = await resolveBusinessId();
  const cached = locationCache.get(businessId);
  if (cached) return cached;
  const location = await tx.location.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  if (!location) {
    throw new Error("This business has no shop location. Apply the stock ledger migration.");
  }
  locationCache.set(businessId, location.id);
  return location.id as string;
}

export async function postMovement(
  tx: Db,
  input: {
    variantId: string;
    type: StockMovementType;
    qtyDelta?: number;
    reservedDelta?: number;
    occurredAt?: Date;
    stockInId?: string | null;
    stockAdjustmentId?: string | null;
    invoiceItemId?: string | null;
    returnItemId?: string | null;
    note?: string | null;
  },
) {
  const qtyDelta = input.qtyDelta ?? 0;
  const reservedDelta = input.reservedDelta ?? 0;
  if (qtyDelta === 0 && reservedDelta === 0) return;
  const businessId = await resolveBusinessId();
  const locationId = await defaultLocationId(tx);
  await tx.inventoryMovement.create({
    data: {
      businessId,
      locationId,
      variantId: input.variantId,
      type: input.type,
      qtyDelta,
      reservedDelta,
      occurredAt: input.occurredAt ?? new Date(),
      stockInId: input.stockInId ?? null,
      stockAdjustmentId: input.stockAdjustmentId ?? null,
      invoiceItemId: input.invoiceItemId ?? null,
      returnItemId: input.returnItemId ?? null,
      note: input.note ?? null,
    },
  });
}

export async function onHandQty(tx: Db, variantId: string) {
  const sum = await tx.inventoryMovement.aggregate({
    where: { variantId },
    _sum: { qtyDelta: true },
  });
  return (sum._sum.qtyDelta ?? 0) as number;
}

export async function postSaleOrReservation(
  tx: Db,
  item: { id: string; variantId: string; qty: number },
  isPreOrder: boolean,
  note: string,
) {
  if (item.qty <= 0) return;
  if (isPreOrder) {
    await postMovement(tx, {
      variantId: item.variantId,
      type: "RESERVATION",
      reservedDelta: item.qty,
      invoiceItemId: item.id,
      note,
    });
    return;
  }
  await postMovement(tx, {
    variantId: item.variantId,
    type: "SALE",
    qtyDelta: -item.qty,
    invoiceItemId: item.id,
    note,
  });
}

export async function reverseItemMovements(tx: Db, invoiceItemId: string, note: string) {
  const rows = await tx.inventoryMovement.findMany({
    where: { invoiceItemId },
    select: { variantId: true, qtyDelta: true, reservedDelta: true },
  });
  if (rows.length === 0) return;
  const variantId = rows[0].variantId as string;
  const qty = rows.reduce((sum: number, row: { qtyDelta: number }) => sum + row.qtyDelta, 0);
  const reserved = rows.reduce(
    (sum: number, row: { reservedDelta: number }) => sum + row.reservedDelta,
    0,
  );
  if (qty !== 0) {
    await postMovement(tx, {
      variantId,
      type: qty < 0 ? "RETURN" : "ADJUSTMENT",
      qtyDelta: -qty,
      invoiceItemId,
      note,
    });
  }
  if (reserved !== 0) {
    await postMovement(tx, {
      variantId,
      type: reserved > 0 ? "RELEASE" : "RESERVATION",
      reservedDelta: -reserved,
      invoiceItemId,
      note,
    });
  }
}

export async function fillReservationsFromReceipt(
  tx: Db,
  input: { variantId: string; receivedQty: number; stockInId: string; note: string },
) {
  const rows = await tx.inventoryMovement.findMany({
    where: { variantId: input.variantId, invoiceItemId: { not: null } },
    select: { invoiceItemId: true, reservedDelta: true, occurredAt: true },
  });
  const fills = planReceiptFulfillment({
    receivedQty: input.receivedQty,
    reservations: openReservationsFromMovements(rows),
  });
  if (fills.length === 0) return;

  for (const fill of fills) {
    await postMovement(tx, {
      variantId: input.variantId,
      type: "RELEASE",
      reservedDelta: -fill.qty,
      invoiceItemId: fill.invoiceItemId,
      stockInId: input.stockInId,
      note: input.note,
    });
    await postMovement(tx, {
      variantId: input.variantId,
      type: "SALE",
      qtyDelta: -fill.qty,
      invoiceItemId: fill.invoiceItemId,
      stockInId: input.stockInId,
      note: input.note,
    });
  }

  const items = await tx.invoiceItem.findMany({
    where: { id: { in: fills.map((fill: { invoiceItemId: string }) => fill.invoiceItemId) } },
    select: { invoiceId: true },
  });
  const invoiceIds = [...new Set(items.map((item: { invoiceId: string }) => item.invoiceId))];
  for (const invoiceId of invoiceIds) {
    await markPreOrderReadyIfFilled(tx, invoiceId as string);
  }
}

async function markPreOrderReadyIfFilled(tx: Db, invoiceId: string) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      isPreOrder: true,
      fulfillmentStatus: true,
      items: { select: { id: true } },
    },
  });
  if (!invoice?.isPreOrder || invoice.fulfillmentStatus !== "AWAITING_SHIPMENT") return;
  const itemIds = invoice.items.map((item: { id: string }) => item.id);
  if (itemIds.length === 0) return;
  const rows = await tx.inventoryMovement.findMany({
    where: { invoiceItemId: { in: itemIds } },
    select: { invoiceItemId: true, reservedDelta: true, occurredAt: true },
  });
  if (openReservationsFromMovements(rows).length > 0) return;
  await tx.invoice.update({
    where: { id: invoiceId },
    data: { fulfillmentStatus: "PREPARING" },
  });
}

export function positionFromMovements(movements: { qtyDelta: number; reservedDelta: number }[]) {
  return stockPosition(movements);
}
