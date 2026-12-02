export const STOCK_MOVEMENT_TYPES = [
  "RECEIPT",
  "SALE",
  "RETURN",
  "ADJUSTMENT",
  "RESERVATION",
  "RELEASE",
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export type MovementBalanceInput = {
  qtyDelta: number;
  reservedDelta: number;
};

export type StockPosition = {
  onHand: number;
  reserved: number;
  /** Units that can be sold from the shelf right now. Reservations wait for a receipt. */
  available: number;
};

export function stockPosition(movements: MovementBalanceInput[]): StockPosition {
  let onHand = 0;
  let reserved = 0;
  for (const movement of movements) {
    onHand += movement.qtyDelta;
    reserved += movement.reservedDelta;
  }
  return {
    onHand,
    reserved,
    available: Math.max(0, onHand),
  };
}

export type OpenReservation = {
  invoiceItemId: string;
  remaining: number;
  openedAt: number;
};

/**
 * A receipt fills the oldest pre-orders first, and only up to the quantity
 * that just arrived. Shelf stock that was already here is left alone.
 */
export function planReceiptFulfillment(input: {
  receivedQty: number;
  reservations: OpenReservation[];
}) {
  const ordered = input.reservations
    .filter((reservation) => reservation.remaining > 0)
    .sort(
      (a, b) =>
        a.openedAt - b.openedAt || a.invoiceItemId.localeCompare(b.invoiceItemId),
    );
  let left = Math.max(0, input.receivedQty);
  const fills: { invoiceItemId: string; qty: number }[] = [];
  for (const reservation of ordered) {
    if (left <= 0) break;
    const qty = Math.min(left, reservation.remaining);
    fills.push({ invoiceItemId: reservation.invoiceItemId, qty });
    left -= qty;
  }
  return fills;
}

export function openReservationsFromMovements(
  movements: {
    invoiceItemId: string | null;
    reservedDelta: number;
    occurredAt: Date;
  }[],
): OpenReservation[] {
  const grouped = new Map<string, { remaining: number; openedAt: number }>();
  for (const movement of movements) {
    if (!movement.invoiceItemId || movement.reservedDelta === 0) continue;
    const current = grouped.get(movement.invoiceItemId) ?? {
      remaining: 0,
      openedAt: movement.occurredAt.getTime(),
    };
    current.remaining += movement.reservedDelta;
    current.openedAt = Math.min(current.openedAt, movement.occurredAt.getTime());
    grouped.set(movement.invoiceItemId, current);
  }
  return [...grouped.entries()]
    .filter(([, value]) => value.remaining > 0)
    .map(([invoiceItemId, value]) => ({
      invoiceItemId,
      remaining: value.remaining,
      openedAt: value.openedAt,
    }));
}

/** The on-hand number the shop used before the ledger: receipts + adjustments − issued sales. */
export function legacyOnHand(variant: {
  stockIns: { qty: number }[];
  adjustments: { qtyDelta: number }[];
  invoiceItems: { qty: number; invoice: { status: string } }[];
}) {
  const received = variant.stockIns.reduce((sum, row) => sum + row.qty, 0);
  const adjusted = variant.adjustments.reduce((sum, row) => sum + row.qtyDelta, 0);
  const sold = variant.invoiceItems.reduce(
    (sum, item) => sum + (item.invoice.status === "ISSUED" ? item.qty : 0),
    0,
  );
  return received + adjusted - sold;
}
