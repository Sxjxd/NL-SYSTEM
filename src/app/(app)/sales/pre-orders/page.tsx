import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { customerLabel } from "@/lib/customer-identity";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { FulfillmentForm } from "./FulfillmentForm";

export const dynamic = "force-dynamic";

const stageLabel: Record<string, string> = {
  AWAITING_SHIPMENT: "Awaiting shipment",
  PREPARING: "Preparing",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
};

export default async function PreOrdersPage() {
  const invoices = await prisma.invoice.findMany({
    where: { isPreOrder: true, status: { in: ["ISSUED", "RETURNED"] } },
    include: {
      customer: true,
      items: {
        include: {
          variant: { include: { product: true } },
          movements: { select: { reservedDelta: true, qtyDelta: true } },
        },
      },
    },
    orderBy: [{ fulfillmentStatus: "asc" }, { issuedDate: "asc" }],
  });

  const open = invoices.filter((invoice) => invoice.fulfillmentStatus !== "DELIVERED");
  const done = invoices.filter((invoice) => invoice.fulfillmentStatus === "DELIVERED");

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Pre-orders</PageTitle>
          <PageDescription>
            {open.length} waiting. Stock on the shelf is unchanged until a receipt fills these orders,
            oldest first.
          </PageDescription>
        </div>
      </PageHeader>

      {open.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-zinc-500">
            No open pre-orders. New ones are created from Sales with Pre-order turned on.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {open.map((invoice) => {
            const slug = encodeURIComponent(invoice.invoiceNo.replace("#", ""));
            return (
              <Card key={invoice.id}>
                <CardContent className="space-y-3 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Link href={`/sales/${slug}`} className="font-semibold hover:underline">
                        {invoice.invoiceNo}
                      </Link>
                      <div className="text-sm text-zinc-600">
                        {invoice.customer ? customerLabel(invoice.customer) : "No customer"}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {invoice.issuedDate.toISOString().slice(0, 10)} · {stageLabel[invoice.fulfillmentStatus]}
                      </div>
                    </div>
                    <FulfillmentForm invoiceNo={invoice.invoiceNo} status={invoice.fulfillmentStatus} />
                  </div>
                  <ul className="space-y-1 text-sm">
                    {invoice.items.map((item) => {
                      const reserved = item.movements.reduce(
                        (sum, movement) => sum + movement.reservedDelta,
                        0,
                      );
                      const waiting =
                        reserved > 0
                          ? reserved
                          : invoice.fulfillmentStatus === "AWAITING_SHIPMENT"
                            ? item.qty
                            : 0;
                      return (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {item.variant.product.brand} {item.variant.product.modelName} · {item.variant.sizeLabel}
                            {item.variant.color ? ` · ${item.variant.color}` : ""} · {item.variant.sku}
                          </span>
                          <span className="text-zinc-600">
                            {item.qty} ordered
                            {waiting > 0 ? (
                              <Badge tone="warning" className="ml-2">{waiting} still waiting</Badge>
                            ) : (
                              <Badge tone="success" className="ml-2">Stock allocated</Badge>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {done.length > 0 ? (
        <p className="text-sm text-zinc-500">{done.length} pre-orders already marked delivered.</p>
      ) : null}
    </Page>
  );
}
