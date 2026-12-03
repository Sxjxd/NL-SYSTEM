"use server";

import { requireCapability } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const fulfillmentValues = [
  "AWAITING_SHIPMENT",
  "PREPARING",
  "DISPATCHED",
  "DELIVERED",
] as const;

export type FulfillmentActionState = { ok?: boolean; error?: string };

export async function setFulfillmentStatus(
  _prev: FulfillmentActionState,
  formData: FormData,
): Promise<FulfillmentActionState> {
  await requireCapability("sales");
  const parsed = z
    .object({
      invoiceNo: z.string().min(1),
      fulfillmentStatus: z.enum(fulfillmentValues),
    })
    .safeParse({
      invoiceNo: formData.get("invoiceNo"),
      fulfillmentStatus: formData.get("fulfillmentStatus"),
    });
  if (!parsed.success) return { error: "Choose a delivery stage." };

  const invoiceNo = parsed.data.invoiceNo.replace(/^#/, "");
  try {
    const invoice = await prisma.invoice.findFirst({
      where: { OR: [{ invoiceNo }, { invoiceNo: `#${invoiceNo}` }] },
      select: { id: true, dispatchedAt: true, deliveredAt: true },
    });
    if (!invoice) return { error: "Invoice not found." };
    const now = new Date();
    const next = parsed.data.fulfillmentStatus;
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        fulfillmentStatus: next,
        dispatchedAt:
          next === "DISPATCHED" || next === "DELIVERED"
            ? invoice.dispatchedAt ?? now
            : invoice.dispatchedAt,
        deliveredAt: next === "DELIVERED" ? invoice.deliveredAt ?? now : invoice.deliveredAt,
      },
    });
  } catch (error) {
    return { error: toActionError(error, "Could not update the delivery stage.") };
  }

  revalidatePath("/sales/pre-orders");
  revalidatePath("/sales");
  revalidatePath(`/sales/${encodeURIComponent(invoiceNo)}`);
  await recordAudit({ action: "setFulfillmentStatus", entityType: "Change", after: { ok: true } });
  return { ok: true };
}
