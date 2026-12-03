export function slugify(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "collection";
}

export function nextSlug(name: string, existingSlugs: string[]) {
  const base = slugify(name);
  const taken = new Set(existingSlugs);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function discountIsValid(input: {
  kind: "PERCENT" | "FIXED_LKR";
  amount: number;
  startsAt?: string | null;
  endsAt?: string | null;
}) {
  if (input.kind === "PERCENT" && (input.amount < 1 || input.amount > 100)) return false;
  if (input.kind === "FIXED_LKR" && input.amount < 1) return false;
  if (input.startsAt && input.endsAt && input.endsAt < input.startsAt) return false;
  return true;
}
