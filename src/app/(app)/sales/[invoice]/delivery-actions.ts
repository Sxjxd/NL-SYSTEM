"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type DeliveryActionState = { ok?: boolean; error?: string };

const optionalDate = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
);

export async function updateDelivery(
  _prev: DeliveryActionState,
  formData: FormData,
): Promise<DeliveryActionState> {
  const actor = await requireCapabilityAction("sales");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      invoiceNo: z.string().min(1),
      courier: z.string().max(80).optional(),
      trackingNumber: z.string().max(80).optional(),
      dispatchedAt: optionalDate,
      deliveredAt: optionalDate,
    })
    .safeParse({
      invoiceNo: formData.get("invoiceNo"),
      courier: formData.get("courier") || undefined,
      trackingNumber: formData.get("trackingNumber") || undefined,
      dispatchedAt: formData.get("dispatchedAt"),
      deliveredAt: formData.get("deliveredAt"),
    });
  if (!parsed.success) return { error: "Check the delivery dates." };

  const invoiceNo = parsed.data.invoiceNo.replace(/^#/, "");
  try {
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { OR: [{ invoiceNo }, { invoiceNo: `#${invoiceNo}` }] },
        select: { id: true, invoiceNo: true },
      });
      if (!invoice) throw new Error("Invoice not found.");
      const courier = parsed.data.courier?.trim() || null;
      const trackingNumber = parsed.data.trackingNumber?.trim() || null;
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          courier,
          trackingNumber,
          dispatchedAt: parsed.data.dispatchedAt
            ? new Date(`${parsed.data.dispatchedAt}T00:00:00.000Z`)
            : null,
          deliveredAt: parsed.data.deliveredAt
            ? new Date(`${parsed.data.deliveredAt}T00:00:00.000Z`)
            : null,
        },
      });
      await recordAudit(tx, actor, {
        action: "delivery.update",
        entityType: "Invoice",
        entityId: invoice.id,
        summary: `${actor.name} updated delivery for ${invoice.invoiceNo}.`,
        after: { courier, trackingNumber },
      });
    });
  } catch (error) {
    return { error: toActionError(error, "Could not save delivery details.") };
  }

  revalidatePath(`/sales/${encodeURIComponent(invoiceNo)}`);
  revalidatePath("/sales/pre-orders");
  return { ok: true };
}
