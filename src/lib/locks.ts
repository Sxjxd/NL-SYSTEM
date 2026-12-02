import { Prisma } from "@prisma/client";

type RawClient = {
  $queryRaw: (query: Prisma.Sql) => Promise<unknown>;
  $executeRaw: (query: Prisma.Sql) => Promise<unknown>;
};

/**
 * Serialize stock changes.
 * Lock the invoice first (when there is one), then variants in id order,
 * so two sales cannot both pass a stock check for the last unit.
 */
export async function lockStockParticipants(
  tx: RawClient,
  input: { invoiceId?: string | null; variantIds: string[] },
) {
  if (input.invoiceId) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "Invoice" WHERE id = ${input.invoiceId} FOR UPDATE`,
    );
  }

  const ids = [...new Set(input.variantIds.filter(Boolean))].sort();
  if (ids.length === 0) return;

  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM "Variant" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
  );
}

/** One allocator at a time for a business's invoice sequence. */
export async function lockInvoiceSequence(tx: RawClient, lockKey: string) {
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0::bigint))`,
  );
}
