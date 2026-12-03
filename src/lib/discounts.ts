export type DiscountKindName = "PERCENT" | "FIXED_LKR";

export type DiscountLine = {
  productId: string;
  qty: number;
  unitPrice: number;
};

export function quoteDiscount(input: {
  kind: DiscountKindName;
  amount: number;
  lines: DiscountLine[];
  collectionProductIds: string[] | null;
}): { discountAmount: number; eligibleSubtotal: number } | { error: string } {
  const allowed = input.collectionProductIds ? new Set(input.collectionProductIds) : null;
  let eligibleSubtotal = 0;
  for (const line of input.lines) {
    if (allowed && !allowed.has(line.productId)) continue;
    const qty = Math.trunc(line.qty);
    const price = Math.trunc(line.unitPrice);
    if (qty > 0 && price > 0) eligibleSubtotal += qty * price;
  }
  if (eligibleSubtotal <= 0) {
    return { error: "This code does not apply to these items." };
  }
  if (input.kind === "PERCENT") {
    const percent = Math.trunc(input.amount);
    if (percent < 1 || percent > 100) return { error: "Percent must be from 1 to 100." };
    const discountAmount = Math.min(eligibleSubtotal, Math.round((eligibleSubtotal * percent) / 100));
    return { discountAmount, eligibleSubtotal };
  }
  const fixed = Math.trunc(input.amount);
  if (fixed < 1) return { error: "Amount must be at least LKR 1." };
  return { discountAmount: Math.min(eligibleSubtotal, fixed), eligibleSubtotal };
}

export function discountWindowOpen(
  discount: { active: boolean; startsAt: Date | null; endsAt: Date | null },
  now: Date,
) {
  if (!discount.active) return false;
  if (discount.startsAt && discount.startsAt.getTime() > now.getTime()) return false;
  if (discount.endsAt && discount.endsAt.getTime() < now.getTime()) return false;
  return true;
}
