import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { invoiceFinancials } from "@/lib/invoices";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import {
  ageInDays,
  phoneLinks,
  waitingQty,
  type PreorderStage,
  type PreorderView,
} from "@/lib/preorders";
import { PreorderBoard } from "./PreorderBoard";

export const dynamic = "force-dynamic";

export default async function PreOrdersPage() {
  await requireCapability("sales");
  const now = new Date();
  const invoices = await prisma.invoice.findMany({
    where: { isPreOrder: true, status: { in: ["ISSUED", "RETURNED"] } },
    include: {
      customer: true,
      payments: { select: { amount: true, voidedAt: true } },
      returnRecords: { include: { items: { select: { invoiceItemId: true, qty: true } } } },
      items: {
        include: {
          variant: { include: { product: true } },
          movements: { select: { reservedDelta: true } },
        },
      },
    },
    orderBy: { issuedDate: "asc" },
  });

  const orders: PreorderView[] = invoices.map((invoice) => {
    const financials = invoiceFinancials({
      status: invoice.status,
      shippingCharge: invoice.shippingCharge,
      discountAmount: invoice.discountAmount,
      items: invoice.items,
      payments: invoice.payments,
      returnRecords: invoice.returnRecords,
    });
    const links = phoneLinks(invoice.customer?.phone);
    const slug = encodeURIComponent(invoice.invoiceNo.replace("#", ""));
    return {
      id: invoice.id,
      invoiceNo: invoice.invoiceNo,
      href: `/sales/${slug}`,
      customerName: invoice.customer?.name ?? "No customer",
      phone: invoice.customer?.phone ?? null,
      instagram: invoice.customer?.instagramHandle ?? null,
      telHref: links.telHref,
      whatsappHref: links.whatsappHref,
      ageDays: ageInDays(invoice.issuedDate, now),
      stage: invoice.fulfillmentStatus as PreorderStage,
      revenue: financials.revenue,
      paid: financials.paid,
      balance: financials.balance,
      items: invoice.items.map((item) => {
        const reserved = item.movements.reduce((sum, movement) => sum + movement.reservedDelta, 0);
        const variantLabel = [item.variant.sizeLabel, item.variant.color].filter(Boolean).join(" · ");
        return {
          id: item.id,
          title: `${item.variant.product.brand} ${item.variant.product.modelName}`,
          variantLabel,
          sku: item.variant.sku,
          imageUrl: item.variant.imageUrl,
          qty: item.qty,
          waiting: waitingQty({ qty: item.qty, reserved }, invoice.fulfillmentStatus),
        };
      }),
    };
  });

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Pre-orders</PageTitle>
          <PageDescription>
            Check who is waiting and move the stage in one tap. A receipt still fills the oldest orders first.
          </PageDescription>
        </div>
      </PageHeader>
      <PreorderBoard orders={orders} />
    </Page>
  );
}
