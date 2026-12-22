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
    next.data = stampRow(next.data, businessId);
    return { kind: "run", args: next };
  }

  if (operation === "createMany") {
    next.data = stampRow(next.data, businessId);
    return { kind: "run", args: next };
  }

  if (operation === "upsert") {
    next.create = stampRow(next.create, businessId) as Record<string, unknown>;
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

/**
 * Prisma `upsert` / `findUnique` accept compound keys such as
 * `{ businessId_key: { businessId, key } }`. `findFirst` does not.
 * Flatten those keys before the tenant ownership lookup.
 */
export function lookupWhere(where: Record<string, unknown> | undefined) {
  if (!where) return {};
  const entries = Object.entries(where);
  if (entries.length !== 1) return where;
  const [key, value] = entries[0]!;
  if (!key.includes("_") || !value || typeof value !== "object" || Array.isArray(value)) {
    return where;
  }
  return value as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Put businessId on a write, including nested creates, so the column default can go. */
export function stampRow(value: unknown, businessId: string): unknown {
  if (Array.isArray(value)) return value.map((row) => stampRow(row, businessId));
  const record = asRecord(value);
  if (!record) return value;
  const next: Record<string, unknown> = { ...record, businessId };
  for (const [key, child] of Object.entries(next)) {
    if (key === "businessId") continue;
    const nested = asRecord(child);
    if (!nested) continue;
    if ("create" in nested || "createMany" in nested) {
      next[key] = stampNestedWrite(nested, businessId);
    }
  }
  return next;
}

function stampNestedWrite(value: Record<string, unknown>, businessId: string) {
  const next = { ...value };
  if ("create" in next) next.create = stampRow(next.create, businessId);
  if ("createMany" in next) {
    const many = asRecord(next.createMany);
    if (many) next.createMany = { ...many, data: stampRow(many.data, businessId) };
  }
  return next;
}
