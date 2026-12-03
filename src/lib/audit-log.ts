import { Prisma } from "@prisma/client";
import { currentActor, type Actor } from "@/lib/actor";
import { changedFields } from "@/lib/audit";
import { prisma, resolveBusinessId } from "@/lib/prisma";

export async function recordAudit(input: {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  actor?: Actor;
}) {
  try {
    const actor = input.actor ?? (await currentActor());
    const businessId = await resolveBusinessId();
    const diff = changedFields(input.before ?? null, input.after ?? null);
    await prisma.auditLog.create({
      data: {
        businessId,
        actorUserId: actor.userId,
        actorName: actor.name || actor.username || "System",
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        before: (diff.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (diff.after ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  } catch (error) {
    console.error("Could not write the activity log.", error);
  }
}
