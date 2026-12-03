"use server";

import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { hashPassword } from "@/lib/password";
import { shopRoles } from "@/lib/permissions";
import { prisma, resolveBusinessId } from "@/lib/prisma";
import { canDeactivate, canDemote } from "@/lib/team-rules";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type TeamActionState = { ok?: boolean; error?: string; password?: string; name?: string };

export async function addTeamMember(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const actor = await requireCapabilityAction("team");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      name: z.string().min(1).max(80),
      email: z.string().email().max(120),
      role: z.enum(shopRoles),
      password: z.string().min(10).max(128),
    })
    .safeParse({
      name: formData.get("name"),
      email: formData.get("email"),
      role: formData.get("role"),
      password: formData.get("password"),
    });
  if (!parsed.success) return { error: "Enter a name, email, role, and a password of at least 10 characters." };
  if (parsed.data.role === "OWNER") return { error: "The shop already has an owner." };

  const email = parsed.data.email.trim().toLowerCase();
  const name = parsed.data.name.trim();
  try {
    await prisma.$transaction(async (tx) => {
      const businessId = await resolveBusinessId();
      const existing = await tx.appUser.findFirst({
        where: { OR: [{ email }, { username: email }] },
        select: { id: true },
      });
      if (existing) {
        throw new Error("This person already has a login. Change their role instead.");
      }
      const passwordHash = await hashPassword(parsed.data.password);
      const user = await tx.appUser.create({
        data: { username: email, name, email, passwordHash, sessionVersion: 0 },
        select: { id: true },
      });
      const membership = await tx.membership.create({
        data: { businessId, userId: user.id, role: parsed.data.role, active: true },
        select: { id: true },
      });
      await recordAudit(tx, actor, {
        action: "team.add",
        entityType: "Membership",
        entityId: membership.id,
        summary: `${actor.name} added ${name} as ${parsed.data.role === "SALES_MANAGER" ? "Sales manager" : parsed.data.role === "MARKETING" ? "Marketing" : "IT executive"}.`,
        after: { email, role: parsed.data.role },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not add this person." };
  }
  revalidatePath("/settings/team");
  return { ok: true, password: parsed.data.password, name };
}

export async function setTeamRole(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const actor = await requireCapabilityAction("team");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      membershipId: z.string().min(1),
      role: z.enum(shopRoles),
      active: z.enum(["yes", "no"]),
    })
    .safeParse({
      membershipId: formData.get("membershipId"),
      role: formData.get("role"),
      active: formData.get("active"),
    });
  if (!parsed.success) return { error: "Could not update this person." };
  if (parsed.data.role === "OWNER") return { error: "The shop already has an owner." };

  try {
    await prisma.$transaction(async (tx) => {
      const businessId = await resolveBusinessId();
      const membership = await tx.membership.findFirst({
        where: { id: parsed.data.membershipId, businessId },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      if (!membership) throw new Error("Person not found.");
      const owners = await tx.membership.count({
        where: { businessId, role: "OWNER", active: true },
      });
      if (!canDemote(actor.userId, membership, parsed.data.role)) {
        throw new Error("The owner role stays with the owner.");
      }
      const nextActive = parsed.data.active === "yes";
      if (membership.active && !nextActive && !canDeactivate(actor.userId, membership, owners)) {
        throw new Error("The owner cannot be deactivated.");
      }
      await tx.membership.update({
        where: { id: membership.id },
        data: { role: parsed.data.role, active: nextActive },
      });
      if (!nextActive) {
        await tx.appUser.update({
          where: { id: membership.userId },
          data: { active: false, sessionVersion: { increment: 1 } },
        });
      } else if (!membership.active) {
        await tx.appUser.update({
          where: { id: membership.userId },
          data: { active: true },
        });
      }
      await recordAudit(tx, actor, {
        action: "team.role",
        entityType: "Membership",
        entityId: membership.id,
        summary: `${actor.name} set ${membership.user.name} to ${parsed.data.role}${nextActive ? "" : ", deactivated"}.`,
        before: { role: membership.role, active: membership.active },
        after: { role: parsed.data.role, active: nextActive, email: membership.user.email },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update this person." };
  }
  revalidatePath("/settings/team");
  return { ok: true };
}
