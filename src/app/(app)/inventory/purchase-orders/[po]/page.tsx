import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { formatLkr } from "@/lib/format";
import { openReservationsFromMovements } from "@/lib/stock-ledger";
import {
  coverWaiting,
  isOverdue,
  purchaseOrderMoney,
  type SupplierPaymentMethod,
} from "@/lib/purchase-orders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Page, PageActions, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { ReceiveForm } from "./ReceiveForm";
import { PaymentForm } from "./PaymentForm";
import { OrderActions } from "./OrderActions";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = {
  DRAFT: "Draft",
  ORDERED: "Ordered",
  PARTLY_RECEIVED: "Partly received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
};

export default async function PurchaseOrderPage({
  params,
}: {
  params: Promise<{ po: string }>;
}) {
  await requireCapability("purchases");
  const poNumber = decodeURIComponent((await params).po);
  const order = await prisma.purchaseOrder.findFirst({
    where: { poNumber },
    include: {
      supplier: true,
      payments: { orderBy: { date: "desc" } },
      lines: {
        include: {
          variant: { include: { product: true } },
        },
      },
    },
  });
  if (!order) notFound();

  const movements = await prisma.inventoryMovement.findMany({
    where: {
      variantId: { in: order.lines.map((line) => line.variantId) },
      invoiceItemId: { not: null },
    },
    select: {
      variantId: true,
      invoiceItemId: true,
      reservedDelta: true,
      occurredAt: true,
      invoiceItem: {
        select: {
          invoice: {
            select: {
              invoiceNo: true,
              customer: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const money = purchaseOrderMoney(order);
  const overdue = isOverdue({
    status: order.status,
    expectedArrival: order.expectedArrival,
    today: new Date(),
  });
  const canReceive = order.status === "ORDERED" || order.status === "PARTLY_RECEIVED";
  const canPay = order.status !== "DRAFT" && order.status !== "CANCELLED";

  return (
    <Page>
      <PageHeader>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <PageTitle>{order.poNumber}</PageTitle>
            <Badge tone={overdue ? "danger" : order.status === "RECEIVED" ? "success" : "neutral"}>
              {overdue ? "Overdue" : statusLabel[order.status]}
            </Badge>
          </div>
          <PageDescription>
            {order.supplier.name}
            {order.expectedArrival ? ` · arrives ${order.expectedArrival.toISOString().slice(0, 10)}` : ""}
            {` · ${formatLkr(money.balance)} still owed`}
          </PageDescription>
        </div>
        <PageActions>
          <Button asChild variant="outline" size="sm">
            <Link href="/inventory/purchase-orders">All orders</Link>
          </Button>
          <OrderActions
            poNumber={order.poNumber}
            status={order.status}
            expectedArrival={order.expectedArrival?.toISOString().slice(0, 10) ?? ""}
            canCancel={
              (order.status === "DRAFT" || order.status === "ORDERED") &&
              order.lines.every((line) => line.qtyReceived === 0)
            }
          />
        </PageActions>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-3">
        <Summary label="Goods" value={formatLkr(money.goods)} />
        <Summary label="Paid" value={formatLkr(money.paid)} />
        <Summary label="Balance" value={formatLkr(money.balance)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lines</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {order.lines.map((line) => {
            const incoming = Math.max(0, line.qty - line.qtyReceived);
            const waiting = openReservationsFromMovements(
              movements.filter((row) => row.variantId === line.variantId),
            ).map((reservation) => {
              const source = movements.find((row) => row.invoiceItemId === reservation.invoiceItemId);
              return {
                invoiceNo: source?.invoiceItem?.invoice.invoiceNo ?? "Invoice",
                customerName: source?.invoiceItem?.invoice.customer?.name ?? "Customer",
                qty: reservation.remaining,
                openedAt: reservation.openedAt,
              };
            });
            const cover = coverWaiting(incoming, waiting);
            return (
              <div key={line.id} className="border-b border-zinc-100 pb-3 last:border-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">
                      {line.variant.product.brand} {line.variant.product.modelName}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {line.variant.sizeLabel}
                      {line.variant.color ? ` · ${line.variant.color}` : ""} · {line.variant.sku}
                    </div>
                  </div>
                  <div className="text-right text-sm">
                    <div>
                      {line.qtyReceived}/{line.qty}
                    </div>
                    <div className="text-xs text-zinc-500">{formatLkr(line.unitCost)} each</div>
                  </div>
                </div>
                <div className="mt-2 text-xs text-zinc-600">
                  {cover.covered.length === 0 ? (
                    <span>{incoming} for the shelf when it arrives.</span>
                  ) : (
                    <span>
                      Covers{" "}
                      {cover.covered
                        .map((row) => `${row.customerName} (${row.invoiceNo}) × ${row.qty}`)
                        .join(", ")}
                      {cover.shelfQty > 0 ? `. ${cover.shelfQty} left for the shelf.` : "."}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {canReceive ? (
        <Card>
          <CardHeader>
            <CardTitle>Receive</CardTitle>
          </CardHeader>
          <CardContent>
            <ReceiveForm
              poNumber={order.poNumber}
              lines={order.lines
                .filter((line) => line.qtyReceived < line.qty)
                .map((line) => ({
                  id: line.id,
                  remaining: line.qty - line.qtyReceived,
                  label: `${line.variant.product.brand} ${line.variant.product.modelName} · ${line.variant.sizeLabel}`,
                }))}
            />
          </CardContent>
        </Card>
      ) : null}

      {canPay ? (
        <Card>
          <CardHeader>
            <CardTitle>Supplier payments</CardTitle>
          </CardHeader>
          <CardContent>
            <PaymentForm
              poNumber={order.poNumber}
              balance={Math.max(0, money.balance)}
              payments={order.payments.map((payment) => ({
                id: payment.id,
                date: payment.date.toISOString().slice(0, 10),
                method: payment.method as SupplierPaymentMethod,
                amount: payment.amount,
                reference: payment.reference ?? "",
                voided: Boolean(payment.voidedAt),
              }))}
            />
          </CardContent>
        </Card>
      ) : null}

      {order.notes ? <p className="text-sm text-zinc-600">{order.notes}</p> : null}
    </Page>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-3 py-3">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
