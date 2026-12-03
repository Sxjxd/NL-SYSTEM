"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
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
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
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
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { OR: [{ invoiceNo }, { invoiceNo: `#${invoiceNo}` }] },
        select: { id: true, invoiceNo: true, fulfillmentStatus: true, dispatchedAt: true, deliveredAt: true },
      });
      if (!invoice) throw new Error("Invoice not found.");
      const now = new Date();
      const next = parsed.data.fulfillmentStatus;
      await tx.invoice.update({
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
      await recordAudit(tx, actor, {
        action: "preorder.stage",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: `${actor.name} moved ${invoice.invoiceNo} to ${next}.`,
        before: { stage: invoice.fulfillmentStatus },
        after: { stage: next },
      });
    });
  } catch (error) {
    return { error: toActionError(error, "Could not update the delivery stage.") };
  }

  revalidatePath("/sales/pre-orders");
  revalidatePath("/sales");
  revalidatePath(`/sales/${encodeURIComponent(invoiceNo)}`);
  return { ok: true };
}
