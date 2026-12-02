import { toCsv } from "@/lib/csv";
import { invoiceFinancials } from "@/lib/invoices";
import { canonicalPaymentMethod, paymentMethodLabel } from "@/lib/payment-methods";
import { salesChannelLabel } from "@/lib/sales-channel";
import { eachColomboDay, colomboDay } from "@/lib/periods";
import { returnedQtyByItem } from "@/lib/returns";

const METHOD_ORDER = ["CASH", "BANK", "CARD", "COD", "KOKO", "OTHER"];

export type ReportItem = {
  id: string;
  qty: number;
  unitPrice: number;
  unitCostAtSale: number;
  sku: string;
  brand: string;
  modelName: string;
  category: string;
  sizeLabel: string;
  imageUrl?: string | null;
};

export type ReportInvoice = {
  id: string;
  invoiceNo: string;
  issuedDate: Date;
  status: string;
  isPreOrder: boolean;
  salesChannel: string | null;
  shippingCharge: number;
  discountAmount: number;
  items: ReportItem[];
  payments: { amount: number; voidedAt?: Date | string | null }[];
  returnRecords: {
    refundAmount: number;
    items: { invoiceItemId: string; qty: number }[];
  }[];
};

export type ReportPayment = {
  method: string;
  amount: number;
  voidedAt?: Date | string | null;
};

export type StockSnapshot = {
  sku: string;
  label: string;
  onHand: number;
  incoming: number;
  reorderPoint: number;
  unitCost: number;
};

export type SalesBreakdown = {
  key: string;
  label: string;
  qty: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  missingCostUnits: number;
  imageUrl?: string | null;
};

export type SalesReport = {
  revenue: number;
  cogs: number;
  grossProfit: number;
  margin: number | null;
  expenses: number;
  netProfit: number;
  orders: number;
  units: number;
  averageOrderValue: number;
  missingCostUnits: number;
  collected: number;
  collectedByMethod: { method: string; label: string; amount: number }[];
  voidedCollected: number;
  refunds: number;
  netCash: number;
  preOrder: { orders: number; units: number; revenue: number; grossProfit: number };
  inStock: { orders: number; units: number; revenue: number; grossProfit: number };
  channels: SalesBreakdown[];
  products: SalesBreakdown[];
  brands: SalesBreakdown[];
  categories: SalesBreakdown[];
  sizes: SalesBreakdown[];
  expenseCategories: { category: string; amount: number }[];
  trend: { day: string; revenue: number; grossProfit: number; orders: number }[];
};

function emptyBucket() {
  return { orders: 0, units: 0, revenue: 0, grossProfit: 0 };
}

function countsAsOrder(status: string, derivedStatus: string) {
  return status !== "CANCELLED" && status !== "RETURNED" && derivedStatus !== "RETURNED";
}

function addBreakdown(
  map: Map<string, SalesBreakdown>,
  key: string,
  label: string,
  qty: number,
  revenue: number,
  cogs: number,
  missing: number,
  imageUrl?: string | null,
) {
  const row = map.get(key) ?? {
    key,
    label,
    qty: 0,
    revenue: 0,
    cogs: 0,
    grossProfit: 0,
    missingCostUnits: 0,
    imageUrl: imageUrl ?? null,
  };
  if (!row.imageUrl && imageUrl) row.imageUrl = imageUrl;
  row.qty += qty;
  row.revenue += revenue;
  row.cogs += cogs;
  row.grossProfit += revenue - cogs;
  row.missingCostUnits += missing;
  map.set(key, row);
}

function sorted(map: Map<string, SalesBreakdown>) {
  return [...map.values()].sort(
    (a, b) => b.revenue - a.revenue || b.grossProfit - a.grossProfit || a.label.localeCompare(b.label),
  );
}

function allocate(revenues: number[], extra: number) {
  if (revenues.length === 0) return [];
  const base = revenues.reduce((sum, value) => sum + value, 0);
  if (extra === 0 || base === 0) return revenues.map(() => 0);
  let used = 0;
  return revenues.map((revenue, index) => {
    if (index === revenues.length - 1) return extra - used;
    const share = Math.round((extra * revenue) / base);
    used += share;
    return share;
  });
}

export function buildSalesReport(input: {
  invoices: ReportInvoice[];
  payments: ReportPayment[];
  refunds: number;
  expenses: { category: string; amount: number }[];
  period: { start: Date; end: Date };
}): SalesReport {
  const products = new Map<string, SalesBreakdown>();
  const brands = new Map<string, SalesBreakdown>();
  const categories = new Map<string, SalesBreakdown>();
  const sizes = new Map<string, SalesBreakdown>();
  const channels = new Map<string, SalesBreakdown>();
  const trendMap = new Map<string, { revenue: number; grossProfit: number; orders: number }>();
  const preOrder = emptyBucket();
  const inStock = emptyBucket();

  let revenue = 0;
  let cogs = 0;
  let orders = 0;
  let units = 0;
  let missingCostUnits = 0;

  for (const invoice of input.invoices) {
    const financials = invoiceFinancials(invoice);
    revenue += financials.revenue;
    cogs += financials.cogs;
    const order = countsAsOrder(invoice.status, financials.derivedStatus);
    if (order) orders += 1;

    const bucket = invoice.isPreOrder ? preOrder : inStock;
    bucket.revenue += financials.revenue;
    bucket.grossProfit += financials.gp;
    if (order) bucket.orders += 1;

    const day = colomboDay(invoice.issuedDate);
    const trend = trendMap.get(day) ?? { revenue: 0, grossProfit: 0, orders: 0 };
    trend.revenue += financials.revenue;
    trend.grossProfit += financials.gp;
    if (order) trend.orders += 1;
    trendMap.set(day, trend);

    const channelKey = invoice.salesChannel ?? "UNRECORDED";
    addBreakdown(
      channels,
      channelKey,
      salesChannelLabel(invoice.salesChannel),
      0,
      financials.revenue,
      financials.cogs,
      0,
    );

    if (!order) continue;
    const returned = returnedQtyByItem(invoice.returnRecords);
    const lines = invoice.items
      .map((item) => {
        const qty = Math.max(0, item.qty - (returned.get(item.id) ?? 0));
        return { item, qty, lineRevenue: qty * item.unitPrice };
      })
      .filter((line) => line.qty > 0);
    const itemsRevenue = lines.reduce((sum, line) => sum + line.lineRevenue, 0);
    const shares = allocate(
      lines.map((line) => line.lineRevenue),
      financials.revenue - itemsRevenue,
    );

    lines.forEach((line, index) => {
      const lineRevenue = line.lineRevenue + (shares[index] ?? 0);
      const lineCogs = line.qty * line.item.unitCostAtSale;
      const missing = line.item.unitCostAtSale === 0 ? line.qty : 0;
      units += line.qty;
      bucket.units += line.qty;
      missingCostUnits += missing;
      const productKey = `${line.item.brand}||${line.item.modelName}`;
      addBreakdown(products, productKey, `${line.item.brand} ${line.item.modelName}`, line.qty, lineRevenue, lineCogs, missing, line.item.imageUrl);
      addBreakdown(brands, line.item.brand, line.item.brand, line.qty, lineRevenue, lineCogs, missing);
      addBreakdown(categories, line.item.category, line.item.category, line.qty, lineRevenue, lineCogs, missing);
      addBreakdown(sizes, line.item.sizeLabel, line.item.sizeLabel, line.qty, lineRevenue, lineCogs, missing);
      const channel = channels.get(channelKey);
      if (channel) {
        channel.qty += line.qty;
        channel.missingCostUnits += missing;
      }
    });
  }

  const grossProfit = revenue - cogs;
  const expenseCategories = new Map<string, number>();
  for (const expense of input.expenses) {
    const category = expense.category.trim() || "Uncategorised";
    expenseCategories.set(category, (expenseCategories.get(category) ?? 0) + expense.amount);
  }
  const expenses = [...expenseCategories.values()].reduce((sum, amount) => sum + amount, 0);
  const collectedByMethod = new Map<string, number>();
  let collected = 0;
  let voidedCollected = 0;
  for (const payment of input.payments) {
    if (payment.voidedAt) {
      voidedCollected += payment.amount;
      continue;
    }
    collected += payment.amount;
    const method = canonicalPaymentMethod(payment.method);
    collectedByMethod.set(method, (collectedByMethod.get(method) ?? 0) + payment.amount);
  }
  const methods = [...collectedByMethod.keys()].sort((a, b) => {
    const ai = METHOD_ORDER.indexOf(a);
    const bi = METHOD_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return {
    revenue,
    cogs,
    grossProfit,
    margin: missingCostUnits > 0 || revenue === 0 ? null : grossProfit / revenue,
    expenses,
    netProfit: grossProfit - expenses,
    orders,
    units,
    averageOrderValue: orders > 0 ? Math.round(revenue / orders) : 0,
    missingCostUnits,
    collected,
    collectedByMethod: methods.map((method) => ({
      method,
      label: paymentMethodLabel(method),
      amount: collectedByMethod.get(method) ?? 0,
    })),
    voidedCollected,
    refunds: input.refunds,
    netCash: collected - input.refunds,
    preOrder,
    inStock,
    channels: sorted(channels),
    products: sorted(products),
    brands: sorted(brands),
    categories: sorted(categories),
    sizes: sorted(sizes),
    expenseCategories: [...expenseCategories.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    trend: eachColomboDay(input.period.start, input.period.end).map((day) => ({
      day,
      revenue: trendMap.get(day)?.revenue ?? 0,
      grossProfit: trendMap.get(day)?.grossProfit ?? 0,
      orders: trendMap.get(day)?.orders ?? 0,
    })),
  };
}

export function classifyStock(stock: StockSnapshot[], soldBySku: Map<string, number>) {
  const lowStock = stock
    .filter((row) => row.onHand + row.incoming <= row.reorderPoint)
    .sort((a, b) => a.onHand + a.incoming - (b.onHand + b.incoming));
  const deadStock = stock
    .filter((row) => row.onHand > 0 && (soldBySku.get(row.sku) ?? 0) === 0)
    .map((row) => ({ ...row, value: row.onHand * row.unitCost }))
    .sort((a, b) => b.value - a.value);
  const stockValue = stock.reduce((sum, row) => sum + Math.max(0, row.onHand) * row.unitCost, 0);
  return { lowStock, deadStock, stockValue };
}

export function salesReportCsv(report: SalesReport) {
  const headers = ["section", "name", "qty", "revenue", "cost", "grossProfit", "missingCostUnits"];
  const row = (
    section: string,
    name: string,
    qty = "",
    revenue = "",
    cost = "",
    grossProfit = "",
    missing = "",
  ) => ({ section, name, qty, revenue, cost, grossProfit, missingCostUnits: missing });
  const rows = [
    row("summary", "Revenue", String(report.units), String(report.revenue), String(report.cogs), String(report.grossProfit), String(report.missingCostUnits)),
    row("summary", "Expenses", "", "", String(report.expenses), String(report.netProfit)),
    row("summary", "Cash collected", "", String(report.collected)),
    row("summary", "Refunds", "", String(report.refunds)),
    row("summary", "Orders", String(report.orders), String(report.averageOrderValue)),
    ...report.products.map((item) =>
      row("product", item.label, String(item.qty), String(item.revenue), String(item.cogs), String(item.grossProfit), String(item.missingCostUnits)),
    ),
    ...report.collectedByMethod.map((item) => row("payment", item.label, "", String(item.amount))),
    ...report.trend.map((day) => row("day", day.day, String(day.orders), String(day.revenue))),
  ];
  return toCsv(headers, rows);
}
