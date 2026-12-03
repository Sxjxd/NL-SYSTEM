"use server";

import { prisma, resolveBusinessId } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { hashPassword } from "@/lib/password";
import { shopRoles } from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type TeamActionState = { ok?: boolean; error?: string; password?: string };

export async function addTeamMember(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  await requireCapability("team");
  const parsed = z
    .object({
      name: z.string().min(1).max(80),
      email: z.string().email().max(120),
      role: z.enum(shopRoles),
      password: z.string().min(8).max(80),
    })
    .safeParse({
      name: formData.get("name"),
      email: formData.get("email"),
      role: formData.get("role"),
      password: formData.get("password"),
    });
  if (!parsed.success) return { error: "Enter a name, email, role, and a password of at least 8 characters." };
  if (parsed.data.role === "OWNER") return { error: "The shop already has an owner." };

  const email = parsed.data.email.trim().toLowerCase();
  try {
    const businessId = await resolveBusinessId();
    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.appUser.upsert({
      where: { username: email },
      update: { name: parsed.data.name.trim(), email, passwordHash, active: true },
      create: {
        username: email,
        name: parsed.data.name.trim(),
        email,
        passwordHash,
      },
    });
    await prisma.membership.upsert({
      where: { businessId_userId: { businessId, userId: user.id } },
      update: { role: parsed.data.role, active: true },
      create: { businessId, userId: user.id, role: parsed.data.role, active: true },
    });
    await recordAudit({
      action: "team.add",
      entityType: "Membership",
      entityId: user.id,
      after: { email, role: parsed.data.role },
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not add this person." };
  }
  revalidatePath("/settings/team");
  return { ok: true };
}

export async function setTeamRole(
  _prev: TeamActionState,
  formData: FormData,
): Promise<TeamActionState> {
  const actor = await requireCapability("team");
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
  const membership = await prisma.membership.findFirst({
    where: { id: parsed.data.membershipId },
    include: { user: { select: { id: true, username: true } } },
  });
  if (!membership) return { error: "Person not found." };
  if (membership.userId === actor.userId && parsed.data.role !== "OWNER") {
    return { error: "You cannot remove your own owner access." };
  }
  if (membership.role === "OWNER" && parsed.data.role !== "OWNER") {
    return { error: "The owner role stays with the owner." };
  }
  await prisma.membership.update({
    where: { id: membership.id },
    data: { role: parsed.data.role, active: parsed.data.active === "yes" },
  });
  await recordAudit({
    action: "team.role",
    entityType: "Membership",
    entityId: membership.id,
    before: { role: membership.role, active: membership.active },
    after: { role: parsed.data.role, active: parsed.data.active === "yes" },
  });
  revalidatePath("/settings/team");
  return { ok: true };
}
