import { requireCapability } from "@/lib/access";
import { decodeCustomerSlug } from "@/lib/invoices";
import { prisma } from "@/lib/prisma";

export async function loadCustomerBySlug(slug: string) {
  await requireCapability("customers");
  const decoded = decodeCustomerSlug(slug);
  const include = {
    invoices: {
      include: {
        items: true,
        payments: true,
        returnRecords: { include: { items: true } },
      },
      orderBy: { issuedDate: "desc" as const },
    },
  };
  return (
    (await prisma.customer.findFirst({ where: { id: decoded }, include })) ??
    prisma.customer.findFirst({ where: { name: decoded }, include })
  );
}
