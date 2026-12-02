export const PURCHASE_ORDER_STATUSES = [
  "DRAFT",
  "ORDERED",
  "PARTLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const;

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const SUPPLIER_PAYMENT_METHODS = ["BANK", "CASH", "CARD"] as const;

export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export const supplierPaymentLabels: Record<SupplierPaymentMethod, string> = {
  BANK: "Bank transfer",
  CASH: "Cash",
  CARD: "Card",
};

export function purchaseOrderMoney(order: {
  shippingCost: number;
  lines: { qty: number; unitCost: number }[];
  payments: { amount: number; voidedAt?: Date | string | null }[];
}) {
  const goods = order.lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
  const total = goods + order.shippingCost;
  const paid = order.payments.reduce(
    (sum, payment) => sum + (payment.voidedAt ? 0 : payment.amount),
    0,
  );
  return { goods, total, paid, balance: total - paid };
}

export function statusAfterReceipt(
  lines: { qty: number; qtyReceived: number }[],
): PurchaseOrderStatus {
  if (lines.length === 0) return "ORDERED";
  const allReceived = lines.every((line) => line.qtyReceived >= line.qty && line.qty > 0);
  const anyReceived = lines.some((line) => line.qtyReceived > 0);
  if (allReceived) return "RECEIVED";
  if (anyReceived) return "PARTLY_RECEIVED";
  return "ORDERED";
}

/** Shipping is spread by line value, and each receipt takes only its share. */
export function shippingForReceipt(input: {
  shippingCost: number;
  poGoodsTotal: number;
  lineQty: number;
  lineUnitCost: number;
  qtyAlreadyReceived: number;
  qtyNow: number;
}) {
  if (
    input.shippingCost <= 0 ||
    input.poGoodsTotal <= 0 ||
    input.lineQty <= 0 ||
    input.qtyNow <= 0
  ) {
    return 0;
  }
  const lineShipping = Math.round(
    (input.shippingCost * input.lineQty * input.lineUnitCost) / input.poGoodsTotal,
  );
  const already = Math.round((lineShipping * input.qtyAlreadyReceived) / input.lineQty);
  const receivedAfter = input.qtyAlreadyReceived + input.qtyNow;
  if (receivedAfter >= input.lineQty) return Math.max(0, lineShipping - already);
  const after = Math.round((lineShipping * receivedAfter) / input.lineQty);
  return Math.max(0, after - already);
}

export type WaitingCustomer = {
  invoiceNo: string;
  customerName: string;
  qty: number;
  openedAt: number;
};

/** Oldest pre-orders take the incoming units. The rest is for the shelf. */
export function coverWaiting(incomingQty: number, waiting: WaitingCustomer[]) {
  const ordered = [...waiting]
    .filter((row) => row.qty > 0)
    .sort((a, b) => a.openedAt - b.openedAt || a.invoiceNo.localeCompare(b.invoiceNo));
  let left = Math.max(0, incomingQty);
  const covered: WaitingCustomer[] = [];
  for (const row of ordered) {
    if (left <= 0) break;
    const qty = Math.min(left, row.qty);
    covered.push({ ...row, qty });
    left -= qty;
  }
  return { covered, shelfQty: left };
}

export function isOverdue(input: {
  status: string;
  expectedArrival: Date | null;
  today: Date;
}) {
  if (!input.expectedArrival) return false;
  if (input.status !== "ORDERED" && input.status !== "PARTLY_RECEIVED") return false;
  const due = Date.UTC(
    input.expectedArrival.getUTCFullYear(),
    input.expectedArrival.getUTCMonth(),
    input.expectedArrival.getUTCDate(),
  );
  const now = Date.UTC(input.today.getUTCFullYear(), input.today.getUTCMonth(), input.today.getUTCDate());
  return due < now;
}

export function formatPoNo(date: Date, orderNumber: number) {
  return `PO${String(date.getUTCFullYear()).slice(-2)}${String(orderNumber).padStart(3, "0")}`;
}
