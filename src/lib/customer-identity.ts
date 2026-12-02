export function normalizePhone(value?: string | null) {
  const compact = (value ?? "").replace(/[^\d+]/g, "").trim();
  return compact || null;
}

export function normalizeInstagram(value?: string | null) {
  const handle = (value ?? "").trim().replace(/^@+/, "").toLowerCase();
  return handle || null;
}

export function customerContact(customer: {
  phone?: string | null;
  instagramHandle?: string | null;
}) {
  const parts: string[] = [];
  if (customer.phone) parts.push(customer.phone);
  if (customer.instagramHandle) {
    const handle = customer.instagramHandle.replace(/^@+/, "");
    parts.push(`@${handle}`);
  }
  return parts.join(" · ");
}

export function customerLabel(customer: {
  name: string;
  phone?: string | null;
  instagramHandle?: string | null;
}) {
  const contact = customerContact(customer);
  return contact ? `${customer.name} · ${contact}` : customer.name;
}
