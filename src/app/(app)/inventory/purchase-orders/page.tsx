import Link from "next/link";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { formatLkr } from "@/lib/format";
import { isOverdue, purchaseOrderMoney } from "@/lib/purchase-orders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = {
  DRAFT: "Draft",
  ORDERED: "Ordered",
  PARTLY_RECEIVED: "Partly received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
};

export default async function PurchaseOrdersPage() {
  await requireCapability("purchases");
  const today = new Date();
  const orders = await prisma.purchaseOrder.findMany({
    include: {
      supplier: { select: { name: true } },
      lines: { select: { qty: true, qtyReceived: true, unitCost: true } },
      payments: { select: { amount: true, voidedAt: true } },
    },
    orderBy: [{ expectedArrival: "asc" }, { createdAt: "desc" }],
  });

  const owed = new Map<string, { name: string; balance: number }>();
  for (const order of orders) {
    if (order.status === "DRAFT" || order.status === "CANCELLED") continue;
    const money = purchaseOrderMoney(order);
    if (money.balance <= 0) continue;
    const row = owed.get(order.supplierId) ?? { name: order.supplier.name, balance: 0 };
    row.balance += money.balance;
    owed.set(order.supplierId, row);
  }
  const supplierBalances = [...owed.values()].sort((a, b) => b.balance - a.balance);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Purchase orders</PageTitle>
          <PageDescription>
            What is coming from suppliers, when it should arrive, and what is still owed.
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link href="/inventory/purchase-orders/new?from=waiting">Order waiting stock</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/inventory/purchase-orders/new">New order</Link>
          </Button>
        </PageActions>
      </PageHeader>

      {supplierBalances.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {supplierBalances.map((supplier) => (
            <div
              key={supplier.name}
              className="min-w-40 shrink-0 rounded-2xl border border-zinc-200 bg-white px-3 py-2.5"
            >
              <div className="truncate text-xs text-zinc-500">{supplier.name}</div>
              <div className="mt-1 text-sm font-semibold tabular-nums">{formatLkr(supplier.balance)}</div>
              <div className="text-[11px] text-zinc-400">still owed</div>
            </div>
          ))}
        </div>
      ) : null}

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-4 py-10 text-center text-sm text-zinc-500">
          No purchase orders yet. Order what customers are waiting for, or start a blank order.
        </div>
      ) : (
        <div className="space-y-2">
          {orders.map((order) => {
            const money = purchaseOrderMoney(order);
            const overdue = isOverdue({
              status: order.status,
              expectedArrival: order.expectedArrival,
              today,
            });
            const units = order.lines.reduce((sum, line) => sum + line.qty, 0);
            const received = order.lines.reduce((sum, line) => sum + line.qtyReceived, 0);
            return (
              <Link
                key={order.id}
                href={`/inventory/purchase-orders/${encodeURIComponent(order.poNumber)}`}
                className="block rounded-2xl border border-zinc-200 bg-white p-3 shadow-[0_1px_2px_rgba(24,24,27,0.04)] hover:border-zinc-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-base font-semibold">{order.supplier.name}</div>
                    <div className="text-sm text-zinc-500">{order.poNumber}</div>
                  </div>
                  <Badge tone={overdue ? "danger" : order.status === "RECEIVED" ? "success" : "neutral"}>
                    {overdue ? "Overdue" : statusLabel[order.status]}
                  </Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-zinc-600">
                  <span className={overdue ? "font-medium text-red-700" : ""}>
                    {order.expectedArrival
                      ? order.expectedArrival.toISOString().slice(0, 10)
                      : "No arrival date"}
                  </span>
                  <span>
                    {received}/{units} received
                  </span>
                  <span>{money.balance > 0 ? `${formatLkr(money.balance)} due` : "Paid"}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Page>
  );
}
