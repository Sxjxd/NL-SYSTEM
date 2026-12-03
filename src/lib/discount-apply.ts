import type { Prisma } from "@prisma/client";
import { discountWindowOpen, quoteDiscount, type DiscountLine } from "@/lib/discounts";

export async function resolveDiscountCode(
  tx: unknown,
  code: string,
  lines: DiscountLine[],
  now = new Date(),
) {
  const db = tx as Prisma.TransactionClient;
  const trimmed = code.trim();
  if (!trimmed) {
    return { discountAmount: 0, discountCode: null as string | null, catalogDiscountId: null as string | null };
  }
  const discount = await db.catalogDiscount.findFirst({
    where: { active: true, code: { equals: trimmed, mode: "insensitive" } },
  });
  if (!discount?.code || !discountWindowOpen(discount, now)) {
    return { error: "That discount code is not active." as const };
  }
  const collectionProductIds = discount.collectionId
    ? (
        await db.collectionProduct.findMany({
          where: { collectionId: discount.collectionId },
          select: { productId: true },
        })
      ).map((row) => row.productId)
    : null;
  const quote = quoteDiscount({
    kind: discount.kind,
    amount: discount.amount,
    lines,
    collectionProductIds,
  });
  if ("error" in quote) return quote;
  return {
    discountAmount: quote.discountAmount,
    discountCode: discount.code,
    catalogDiscountId: discount.id,
  };
}
