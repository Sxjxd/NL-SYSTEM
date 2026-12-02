import { normalizeInstagram, normalizePhone } from "@/lib/customer-identity";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function resolveCustomer(
  tx: Db,
  input: {
    name: string;
    phone?: string | null;
    instagramHandle?: string | null;
    address?: string | null;
    customerId?: string | null;
  },
) {
  const name = input.name.trim();
  if (!name) throw new Error("Customer name is required.");
  const phone = normalizePhone(input.phone);
  const instagramHandle = normalizeInstagram(input.instagramHandle);
  const address = input.address?.trim() || null;

  const byPhone = phone
    ? await tx.customer.findFirst({ where: { phone } })
    : null;
  const byInstagram = instagramHandle
    ? await tx.customer.findFirst({ where: { instagramHandle } })
    : null;
  if (byPhone && byInstagram && byPhone.id !== byInstagram.id) {
    throw new Error(
      "That phone number and Instagram handle belong to different customers.",
    );
  }

  const selected = input.customerId
    ? await tx.customer.findFirst({ where: { id: input.customerId } })
    : null;
  if (selected && byPhone && byPhone.id !== selected.id) {
    throw new Error("That phone number is already saved on another customer.");
  }
  if (selected && byInstagram && byInstagram.id !== selected.id) {
    throw new Error("That Instagram handle is already saved on another customer.");
  }

  const existing = selected ?? byPhone ?? byInstagram;
  if (existing) {
    return tx.customer.update({
      where: { id: existing.id },
      data: {
        name,
        phone: phone ?? existing.phone,
        instagramHandle: instagramHandle ?? existing.instagramHandle,
        address: address ?? existing.address,
      },
    });
  }

  return tx.customer.create({
    data: {
      name,
      phone,
      instagramHandle,
      address,
    },
  });
}
