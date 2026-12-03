"use server";

import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { normalizeInstagram, normalizePhone } from "@/lib/customer-identity";
import { decodeCustomerSlug } from "@/lib/invoices";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type CustomerActionState = {
  ok?: boolean;
  error?: string;
};

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (value == null ? "" : value),
    z.string().max(max).optional().or(z.literal("")),
  );

const updateCustomerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  phone: optionalText(40),
  instagramHandle: optionalText(60),
  address: optionalText(240),
  notes: optionalText(500),
});

export async function updateCustomer(
  _prevState: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  await requireCapability("customers");
  const parsed = updateCustomerSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    phone: formData.get("phone"),
    instagramHandle: formData.get("instagramHandle"),
    address: formData.get("address"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    return { error: "Please check the customer details." };
  }

  const v = parsed.data;
  const name = v.name.trim();
  const phone = normalizePhone(v.phone);
  const instagramHandle = normalizeInstagram(v.instagramHandle);

  try {
    const existing = await prisma.customer.findFirst({ where: { id: v.id } });
    if (!existing) return { error: "Customer not found." };
    if (phone) {
      const clash = await prisma.customer.findFirst({ where: { phone, NOT: { id: existing.id } } });
      if (clash) return { error: "That phone number is already saved on another customer." };
    }
    if (instagramHandle) {
      const clash = await prisma.customer.findFirst({
        where: { instagramHandle, NOT: { id: existing.id } },
      });
      if (clash) return { error: "That Instagram handle is already saved on another customer." };
    }

    await prisma.customer.update({
      where: { id: existing.id },
      data: {
        name,
        phone,
        instagramHandle,
        address: v.address?.trim() || null,
        notes: v.notes?.trim() || null,
      },
    });
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not update customer. Please try again.",
    };
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${v.id}`);
  revalidatePath("/sales");
  return { ok: true };
}

export async function loadCustomerBySlug(slug: string) {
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
