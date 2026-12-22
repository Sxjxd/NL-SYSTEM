import { PrismaClient } from "@prisma/client";
import { lookupWhere, ownershipCheckOperations, scopeTenantArgs } from "@/lib/tenant-scope";
import { TENANT_DELEGATE, currentBusinessSlug, isTenantModel } from "@/lib/tenant";

const globalForPrisma = globalThis as unknown as {
  prismaBase?: PrismaClient;
  prisma?: ReturnType<typeof createClient>;
  businessId?: string;
};

export const prismaBase =
  globalForPrisma.prismaBase ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prismaBase = prismaBase;

export async function resolveBusinessId(): Promise<string> {
  if (globalForPrisma.businessId) return globalForPrisma.businessId;
  const slug = currentBusinessSlug();
  const business = await prismaBase.business.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (!business) {
    throw new Error(
      `Business "${slug}" is not in the database. Apply prisma/migrations/20261202120000_tenant_foundation before using this version.`,
    );
  }
  globalForPrisma.businessId = business.id;
  return business.id;
}

type OwnedRow = { businessId: string };
type TenantDelegate = {
  findFirst: (args: {
    where: Record<string, unknown>;
    select: { businessId: true };
  }) => Promise<OwnedRow | null>;
};

function delegateFor(model: string): TenantDelegate {
  const name = TENANT_DELEGATE[model as keyof typeof TENANT_DELEGATE];
  return (prismaBase as unknown as Record<string, TenantDelegate>)[name]!;
}

function createClient() {
  return prismaBase.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!isTenantModel(model)) return query(args);

          const businessId = await resolveBusinessId();
          const scoped = scopeTenantArgs(operation, args, businessId);
          const run = query as (nextArgs: unknown) => Promise<unknown>;

          if (scoped.kind === "upsert") {
            const where = lookupWhere(scoped.args.where);
            let existing: OwnedRow | null;
            try {
              existing = await delegateFor(model).findFirst({
                where,
                select: { businessId: true },
              });
            } catch (error) {
              console.error("[tenant.upsert]", {
                model,
                operation,
                where,
                error: error instanceof Error ? error.message : String(error),
              });
              throw error;
            }
            if (existing && existing.businessId !== businessId) {
              throw new Error("Record not found.");
            }
            return run(scoped.args);
          }

          if (ownershipCheckOperations(operation)) {
            const where = lookupWhere(
              (args as { where?: Record<string, unknown> }).where,
            );
            const existing = await delegateFor(model).findFirst({
              where,
              select: { businessId: true },
            });
            if (!existing || existing.businessId !== businessId) {
              if (operation === "findUnique") return null;
              throw new Error("Record not found.");
            }
            return run(args);
          }

          if (scoped.kind === "pass") return run(args);
          return run(scoped.args);
        },
      },
    },
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
