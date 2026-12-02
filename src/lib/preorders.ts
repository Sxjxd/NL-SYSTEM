export const PREORDER_STAGES = [
  { id: "AWAITING_SHIPMENT", label: "Waiting", full: "Awaiting shipment" },
  { id: "PREPARING", label: "Preparing", full: "Preparing" },
  { id: "DISPATCHED", label: "Sent", full: "Dispatched" },
  { id: "DELIVERED", label: "Done", full: "Delivered" },
] as const;

export type PreorderStage = (typeof PREORDER_STAGES)[number]["id"];

export type PreorderItemView = {
  id: string;
  title: string;
  variantLabel: string;
  sku: string;
  imageUrl: string | null;
  qty: number;
  waiting: number;
};

export type PreorderView = {
  id: string;
  invoiceNo: string;
  href: string;
  customerName: string;
  phone: string | null;
  instagram: string | null;
  telHref: string | null;
  whatsappHref: string | null;
  ageDays: number;
  stage: PreorderStage;
  revenue: number;
  paid: number;
  balance: number;
  items: PreorderItemView[];
};

export function ageInDays(issued: Date, now: Date) {
  const day = 24 * 60 * 60 * 1000;
  const issuedDay = Date.UTC(issued.getUTCFullYear(), issued.getUTCMonth(), issued.getUTCDate());
  const nowDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.round((nowDay - issuedDay) / day));
}

export function ageLabel(days: number) {
  if (days <= 0) return "Today";
  if (days === 1) return "1 day waiting";
  return `${days} days waiting`;
}

export function ageTone(days: number): "neutral" | "warning" | "danger" {
  if (days >= 14) return "danger";
  if (days >= 7) return "warning";
  return "neutral";
}

export function waitingQty(
  item: { qty: number; reserved: number },
  stage: string,
) {
  if (item.reserved > 0) return item.reserved;
  if (stage === "AWAITING_SHIPMENT") return item.qty;
  return 0;
}

/** Sri Lankan mobiles become +94 links. Nothing is sent until the owner taps. */
export function phoneLinks(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return { telHref: null, whatsappHref: null };
  let intl = digits.startsWith("00") ? digits.slice(2) : digits;
  if (intl.startsWith("0")) intl = `94${intl.slice(1)}`;
  else if (intl.length === 9) intl = `94${intl}`;
  return {
    telHref: `tel:+${intl}`,
    whatsappHref: `https://wa.me/${intl}`,
  };
}

export function paymentSummary(input: { paid: number; balance: number }) {
  if (input.paid > 0 && input.balance <= 0) {
    return { label: "Paid", tone: "success" as const };
  }
  if (input.paid > 0 && input.balance > 0) {
    return { label: "Deposit", tone: "warning" as const };
  }
  return { label: "Unpaid", tone: "danger" as const };
}

export function unitsWaiting(order: Pick<PreorderView, "items">) {
  return order.items.reduce((sum, item) => sum + item.waiting, 0);
}

export function summarizeOpen(orders: PreorderView[]) {
  const open = orders.filter((order) => order.stage !== "DELIVERED");
  const units = open.reduce((sum, order) => sum + unitsWaiting(order), 0);
  const balance = open.reduce((sum, order) => sum + Math.max(0, order.balance), 0);
  const revenue = open.reduce((sum, order) => sum + order.revenue, 0);
  const oldest = open.reduce((max, order) => Math.max(max, order.ageDays), 0);
  return {
    orders: open.length,
    units,
    balance,
    revenue,
    oldest,
  };
}

export function stageCounts(orders: PreorderView[]) {
  const counts = Object.fromEntries(PREORDER_STAGES.map((stage) => [stage.id, 0])) as Record<
    PreorderStage,
    number
  >;
  for (const order of orders) counts[order.stage] += 1;
  return counts;
}

export function preorderMatches(order: PreorderView, rawQuery: string) {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    order.customerName,
    order.phone ?? "",
    order.instagram ?? "",
    order.invoiceNo,
    ...order.items.flatMap((item) => [item.title, item.variantLabel, item.sku]),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

export type ProductGroup = {
  key: string;
  title: string;
  detail: string;
  imageUrl: string | null;
  units: number;
  rows: { order: PreorderView; item: PreorderItemView }[];
};

export function groupByProduct(orders: PreorderView[]): ProductGroup[] {
  const groups = new Map<string, ProductGroup>();
  for (const order of orders) {
    for (const item of order.items) {
      const key = `${item.title} · ${item.variantLabel}`;
      const group = groups.get(key) ?? {
        key,
        title: item.title,
        detail: item.variantLabel,
        imageUrl: item.imageUrl,
        units: 0,
        rows: [],
      };
      group.units += item.waiting > 0 ? item.waiting : item.qty;
      group.rows.push({ order, item });
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.units - a.units || a.title.localeCompare(b.title),
  );
}
