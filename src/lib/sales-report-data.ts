import { Prisma } from "@prisma/client";
import { currentActor } from "@/lib/actor";
import { canViewProfit } from "@/lib/permissions";
import { prisma, prismaBase, resolveBusinessId } from "@/lib/prisma";
import { purchaseOrderMoney } from "@/lib/purchase-orders";
import { resolvePeriod } from "@/lib/periods";
import { invoiceFinancials, sumActivePayments } from "@/lib/invoices";
import {
  buildSalesReport,
  classifyStock,
  type ReportInvoice,
  type StockSnapshot,
} from "@/lib/sales-report";
import { returnedQtyByItem } from "@/lib/returns";

const invoiceSelect = {
  id: true,
  invoiceNo: true,
  issuedDate: true,
  status: true,
  isPreOrder: true,
  salesChannel: true,
  shippingCharge: true,
  discountAmount: true,
  fulfillmentStatus: true,
  items: {
    select: {
      id: true,
      qty: true,
      unitPrice: true,
      unitCostAtSale: true,
      variant: {
        select: {
          sku: true,
          sizeLabel: true,
          imageUrl: true,
          product: { select: { brand: true, modelName: true, category: true } },
        },
      },
    },
  },
  payments: { select: { amount: true, voidedAt: true, method: true } },
  returnRecords: {
    select: { refundAmount: true, items: { select: { invoiceItemId: true, qty: true } } },
  },
  customer: { select: { name: true } },
} as const;

type InvoiceRow = {
  id: string;
  invoiceNo: string;
  issuedDate: Date;
  status: string;
  isPreOrder: boolean;
  salesChannel: string | null;
  shippingCharge: number;
  discountAmount: number;
  fulfillmentStatus: string;
  items: {
    id: string;
    qty: number;
    unitPrice: number;
    unitCostAtSale: number;
    variant: {
      sku: string;
      sizeLabel: string;
      imageUrl: string | null;
      product: { brand: string; modelName: string; category: string };
    };
  }[];
  payments: { amount: number; voidedAt: Date | null; method: string }[];
  returnRecords: { refundAmount: number; items: { invoiceItemId: string; qty: number }[] }[];
  customer: { name: string } | null;
};

function toReportInvoice(invoice: InvoiceRow): ReportInvoice {
  return {
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    issuedDate: invoice.issuedDate,
    status: invoice.status,
    isPreOrder: invoice.isPreOrder,
    salesChannel: invoice.salesChannel,
    shippingCharge: invoice.shippingCharge,
    discountAmount: invoice.discountAmount,
    payments: invoice.payments,
    returnRecords: invoice.returnRecords,
    items: invoice.items.map((item) => ({
      id: item.id,
      qty: item.qty,
      unitPrice: item.unitPrice,
      unitCostAtSale: item.unitCostAtSale,
      sku: item.variant.sku,
      imageUrl: item.variant.imageUrl,
      brand: item.variant.product.brand,
      modelName: item.variant.product.modelName,
      category: item.variant.product.category,
      sizeLabel: item.variant.sizeLabel,
    })),
  };
}

async function invoicesBetween(start: Date, end: Date) {
  const rows = await prisma.invoice.findMany({
    where: {
      issuedDate: { gte: start, lt: end },
      status: { in: ["ISSUED", "RETURNED", "CANCELLED"] },
    },
    select: invoiceSelect,
  });
  return (rows as InvoiceRow[]).map(toReportInvoice);
}

async function paymentsBetween(start: Date, end: Date) {
  const [active, voided] = await Promise.all([
    prisma.payment.groupBy({
      by: ["method"],
      where: { date: { gte: start, lt: end }, voidedAt: null },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { date: { gte: start, lt: end }, voidedAt: { not: null } },
      _sum: { amount: true },
    }),
  ]);
  return [
    ...active.map((row) => ({
      method: row.method,
      amount: row._sum.amount ?? 0,
      voidedAt: null,
    })),
    { method: "VOIDED", amount: voided._sum.amount ?? 0, voidedAt: new Date(0) },
  ];
}

async function periodInputs(start: Date, end: Date) {
  const [invoices, payments, refunds, expenses] = await Promise.all([
    invoicesBetween(start, end),
    paymentsBetween(start, end),
    prisma.returnRecord.aggregate({
      where: { date: { gte: start, lt: end } },
      _sum: { refundAmount: true },
    }),
    prisma.expense.findMany({
      where: { date: { gte: start, lt: end } },
      select: { category: true, amount: true },
    }),
  ]);
  return { invoices, payments, refunds: refunds._sum.refundAmount ?? 0, expenses };
}

async function stockSnapshots(businessId: string): Promise<StockSnapshot[]> {
  const rows = await prismaBase.$queryRaw<
    {
      sku: string;
      label: string;
      onHand: number;
      incoming: number;
      reorderPoint: number;
      unitCost: number;
    }[]
  >(Prisma.sql`
    SELECT
      v.sku,
      p.brand || ' ' || p."modelName" || ' · ' || v."sizeLabel" AS label,
      COALESCE(m.on_hand, 0)::int AS "onHand",
      COALESCE(inc.incoming, 0)::int AS incoming,
      v."reorderPoint" AS "reorderPoint",
      COALESCE(cost.unit_cost, 0)::int AS "unitCost"
    FROM "Variant" v
    JOIN "Product" p ON p.id = v."productId"
    LEFT JOIN (
      SELECT "variantId", SUM("qtyDelta") AS on_hand
      FROM "InventoryMovement"
      WHERE "businessId" = ${businessId}
      GROUP BY "variantId"
    ) m ON m."variantId" = v.id
    LEFT JOIN (
      SELECT l."variantId", SUM(l.qty - l."qtyReceived") AS incoming
      FROM "PurchaseOrderLine" l
      JOIN "PurchaseOrder" po ON po.id = l."purchaseOrderId"
      WHERE po."businessId" = ${businessId}
        AND po.status IN ('ORDERED', 'PARTLY_RECEIVED')
      GROUP BY l."variantId"
    ) inc ON inc."variantId" = v.id
    LEFT JOIN LATERAL (
      SELECT (
        s."unitCost" + CASE
          WHEN s.qty > 0 THEN ROUND(COALESCE(s."extraCost", 0)::numeric / s.qty)::int
          ELSE 0
        END
      ) AS unit_cost
      FROM "StockIn" s
      WHERE s."variantId" = v.id AND s."businessId" = ${businessId}
      ORDER BY s."receivedDate" DESC
      LIMIT 1
    ) cost ON true
    WHERE v."businessId" = ${businessId} AND v.active = true
  `);
  return rows.map((row) => ({
    sku: row.sku,
    label: row.label,
    onHand: Number(row.onHand),
    incoming: Number(row.incoming),
    reorderPoint: Number(row.reorderPoint),
    unitCost: Number(row.unitCost),
  }));
}

function soldBySku(invoices: ReportInvoice[]) {
  const sold = new Map<string, number>();
  for (const invoice of invoices) {
    if (invoice.status === "CANCELLED" || invoice.status === "RETURNED") continue;
    if (invoiceFinancials(invoice).derivedStatus === "RETURNED") continue;
    const returned = returnedQtyByItem(invoice.returnRecords);
    for (const item of invoice.items) {
      const qty = Math.max(0, item.qty - (returned.get(item.id) ?? 0));
      if (qty <= 0) continue;
      sold.set(item.sku, (sold.get(item.sku) ?? 0) + qty);
    }
  }
  return sold;
}

export async function currentMembershipRole() {
  const actor = await currentActor();
  return actor.active ? actor.role : "STAFF";
}

export async function loadSalesReport(range: {
  start: Date;
  end: Date;
  priorStart: Date;
  priorEnd: Date;
}) {
  const businessId = await resolveBusinessId();
  const role = await currentMembershipRole();
  const [currentInputs, priorInputs, openInvoices, purchaseOrders, stock] = await Promise.all([
    periodInputs(range.start, range.end),
    periodInputs(range.priorStart, range.priorEnd),
    prisma.invoice.findMany({
      where: { status: "ISSUED" },
      select: invoiceSelect,
      orderBy: { issuedDate: "desc" },
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { in: ["ORDERED", "PARTLY_RECEIVED", "RECEIVED"] } },
      select: {
        shippingCost: true,
        lines: { select: { qty: true, unitCost: true } },
        payments: { select: { amount: true, voidedAt: true } },
      },
    }),
    stockSnapshots(businessId),
  ]);

  const current = buildSalesReport({ ...currentInputs, period: { start: range.start, end: range.end } });
  const prior = buildSalesReport({
    ...priorInputs,
    period: { start: range.priorStart, end: range.priorEnd },
  });

  let outstanding = 0;
  let preOrderDeposits = 0;
  let preOrderDue = 0;
  const openRows: { invoiceNo: string; customer: string; balance: number }[] = [];
  for (const invoice of openInvoices as InvoiceRow[]) {
    const financials = invoiceFinancials(toReportInvoice(invoice));
    if (financials.balance > 0) {
      outstanding += financials.balance;
      openRows.push({
        invoiceNo: invoice.invoiceNo,
        customer: invoice.customer?.name ?? "",
        balance: financials.balance,
      });
    }
    if (invoice.isPreOrder && invoice.fulfillmentStatus !== "DELIVERED") {
      preOrderDeposits += sumActivePayments(invoice.payments);
      if (financials.balance > 0) preOrderDue += financials.balance;
    }
  }
  openRows.sort((a, b) => b.balance - a.balance);

  const supplierOwed = purchaseOrders.reduce((sum, order) => {
    const balance = purchaseOrderMoney(order).balance;
    return sum + (balance > 0 ? balance : 0);
  }, 0);
  const position = classifyStock(stock, soldBySku(currentInputs.invoices));

  return {
    showProfit: canViewProfit(role),
    current,
    prior,
    outstanding,
    preOrderDeposits,
    preOrderDue,
    openRows,
    supplierOwed,
    stockValue: position.stockValue,
    lowStock: position.lowStock,
    deadStock: position.deadStock,
  };
}

export async function loadApiShopSnapshot(businessId: string, now = new Date()) {
  const period = resolvePeriod({ preset: "today", now });
  const [invoiceRows, activePayments, voidedPayments, refunds, expenses, openInvoices, purchaseOrders, stock, draftCount] =
    await Promise.all([
      prismaBase.invoice.findMany({
        where: {
          businessId,
          issuedDate: { gte: period.start, lt: period.end },
          status: { in: ["ISSUED", "RETURNED", "CANCELLED"] },
        },
        select: invoiceSelect,
      }),
      prismaBase.payment.groupBy({
        by: ["method"],
        where: { businessId, date: { gte: period.start, lt: period.end }, voidedAt: null },
        _sum: { amount: true },
      }),
      prismaBase.payment.aggregate({
        where: { businessId, date: { gte: period.start, lt: period.end }, voidedAt: { not: null } },
        _sum: { amount: true },
      }),
      prismaBase.returnRecord.aggregate({
        where: { businessId, date: { gte: period.start, lt: period.end } },
        _sum: { refundAmount: true },
      }),
      prismaBase.expense.findMany({
        where: { businessId, date: { gte: period.start, lt: period.end } },
        select: { category: true, amount: true },
      }),
      prismaBase.invoice.findMany({
        where: { businessId, status: "ISSUED" },
        select: invoiceSelect,
      }),
      prismaBase.purchaseOrder.findMany({
        where: { businessId, status: { in: ["ORDERED", "PARTLY_RECEIVED", "RECEIVED"] } },
        select: {
          shippingCost: true,
          lines: { select: { qty: true, unitCost: true } },
          payments: { select: { amount: true, voidedAt: true } },
        },
      }),
      stockSnapshots(businessId),
      prismaBase.product.count({ where: { businessId, status: "DRAFT", active: true } }),
    ]);

  const invoices = (invoiceRows as InvoiceRow[]).map(toReportInvoice);
  const report = buildSalesReport({
    invoices,
    payments: [
      ...activePayments.map((row) => ({
        method: row.method,
        amount: row._sum.amount ?? 0,
        voidedAt: null,
      })),
      { method: "VOIDED", amount: voidedPayments._sum.amount ?? 0, voidedAt: new Date(0) },
    ],
    refunds: refunds._sum.refundAmount ?? 0,
    expenses,
    period: { start: period.start, end: period.end },
  });

  let outstanding = 0;
  const unpaid: { invoiceNo: string; customerName: string; balance: number }[] = [];
  for (const invoice of openInvoices as InvoiceRow[]) {
    const financials = invoiceFinancials(toReportInvoice(invoice));
    if (financials.balance > 0) {
      outstanding += financials.balance;
      unpaid.push({
        invoiceNo: invoice.invoiceNo,
        customerName: invoice.customer?.name ?? "",
        balance: financials.balance,
      });
    }
  }
  unpaid.sort((a, b) => b.balance - a.balance);

  const owedToSuppliers = purchaseOrders.reduce((sum, order) => {
    const balance = purchaseOrderMoney(order).balance;
    return sum + (balance > 0 ? balance : 0);
  }, 0);
  const position = classifyStock(stock, soldBySku(invoices));

  return {
    summary: {
      revenue: report.revenue,
      collected: report.collected,
      orders: report.orders,
      grossProfit: report.grossProfit,
      netProfit: report.netProfit,
      outstanding,
    },
    attention: {
      lowStock: position.lowStock.map((row) => ({
        sku: row.sku,
        name: row.label,
        onHand: row.onHand,
        incoming: row.incoming,
      })),
      unpaid,
      draftCount,
      owedToSuppliers,
    },
  };
}
