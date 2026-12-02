type QueryArgs = {
  where?: Record<string, unknown>;
  data?: unknown;
  create?: Record<string, unknown>;
  update?: Record<string, unknown>;
};

const LIST_OPERATIONS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "deleteMany",
]);

export type ScopedQuery =
  | { kind: "pass"; args: QueryArgs }
  | { kind: "run"; args: QueryArgs }
  | { kind: "upsert"; args: QueryArgs };

/**
 * Stamp businessId onto a Prisma query without dropping existing filters.
 * List filters are AND-ed so an `OR` search cannot escape the business.
 */
export function scopeTenantArgs(
  operation: string,
  args: QueryArgs | undefined,
  businessId: string,
): ScopedQuery {
  const next: QueryArgs = { ...(args ?? {}) };

  if (LIST_OPERATIONS.has(operation)) {
    next.where = { AND: [next.where ?? {}, { businessId }] };
    return { kind: "run", args: next };
  }

  if (operation === "create") {
    next.data = { ...(asRecord(next.data) ?? {}), businessId };
    return { kind: "run", args: next };
  }

  if (operation === "createMany") {
    if (Array.isArray(next.data)) {
      next.data = next.data.map((row) => ({ ...asRecord(row), businessId }));
    } else if (next.data && typeof next.data === "object") {
      next.data = { ...asRecord(next.data), businessId };
    }
    return { kind: "run", args: next };
  }

  if (operation === "upsert") {
    next.create = { ...(next.create ?? {}), businessId };
    return { kind: "upsert", args: next };
  }

  return { kind: "pass", args: next };
}

export function ownershipCheckOperations(operation: string) {
  return (
    operation === "findUnique" ||
    operation === "findUniqueOrThrow" ||
    operation === "update" ||
    operation === "delete"
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
