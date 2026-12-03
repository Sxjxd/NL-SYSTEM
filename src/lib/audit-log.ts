import { Prisma } from "@prisma/client";
import type { Actor } from "@/lib/actor";
import { changedFields } from "@/lib/audit";
import { resolveBusinessId } from "@/lib/prisma";

const SECRET_KEYS = new Set(["password", "passwordHash", "token", "keyHash", "authorization"]);

export function sanitizeAuditPayload(
  value: Record<string, unknown> | null | undefined,
): Record<string, string | number | boolean | null> | null {
  if (!value) return null;
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEYS.has(key)) continue;
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "number" ||
      typeof item === "boolean"
    ) {
      out[key] = item;
    }
  }
  return out;
}

export async function recordAudit(
  tx: unknown,
  actor: Actor,
  event: {
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    before?: Record<string, string | number | boolean | null> | null;
    after?: Record<string, string | number | boolean | null> | null;
  },
): Promise<void> {
  const businessId = await resolveBusinessId();
  const before = sanitizeAuditPayload(event.before);
  const after = sanitizeAuditPayload(event.after);
  const diff = changedFields(before, after);
  await (tx as Prisma.TransactionClient).auditLog.create({
    data: {
      businessId,
      actorUserId: actor.userId,
      actorName: actor.name || actor.username || "System",
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? null,
      summary: event.summary,
      before: (diff.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (diff.after ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}
