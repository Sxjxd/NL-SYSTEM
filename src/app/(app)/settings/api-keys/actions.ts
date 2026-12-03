"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDenied, requireCapabilityAction } from "@/lib/access";
import { apiScopes, generateApiKey } from "@/lib/api-auth";
import { recordAudit } from "@/lib/audit-log";
import { prisma, resolveBusinessId } from "@/lib/prisma";

type State = { ok?: boolean; error?: string; token?: string; name?: string };

const offered = apiScopes.filter((scope) => scope !== "orders:write");

export async function createApiKey(_prev: State, formData: FormData): Promise<State> {
  const actor = await requireCapabilityAction("apiKeys");
  if (isDenied(actor)) return actor;
  const scopes = offered.filter((scope) => formData.get(scope) === "on");
  const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse({ name: formData.get("name") });
  if (!parsed.success) return { error: "Enter a name for the key." };
  if (scopes.length === 0) return { error: "Choose at least one scope." };
  const minted = generateApiKey();
  try {
    await prisma.$transaction(async (tx) => {
      const row = await tx.apiKey.create({
        data: {
          businessId: await resolveBusinessId(),
          name: parsed.data.name,
          prefix: minted.prefix,
          keyHash: minted.hash,
          scopes,
          createdByUserId: actor.userId,
        },
      });
      await recordAudit(tx, actor, {
        action: "apikey.create",
        entityType: "ApiKey",
        entityId: row.id,
        summary: `Created API key ${parsed.data.name}.`,
        after: { name: parsed.data.name, prefix: minted.prefix, scopes: scopes.join(",") },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not create the key." };
  }
  revalidatePath("/settings/api-keys");
  return { ok: true, token: minted.token, name: parsed.data.name };
}

export async function revokeApiKey(_prev: State, formData: FormData): Promise<State> {
  const actor = await requireCapabilityAction("apiKeys");
  if (isDenied(actor)) return actor;
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Key not found." };
  try {
    await prisma.$transaction(async (tx) => {
      const row = await tx.apiKey.update({
        where: { id },
        data: { revokedAt: new Date() },
        select: { id: true, name: true, revokedAt: true },
      });
      await recordAudit(tx, actor, {
        action: "apikey.revoke",
        entityType: "ApiKey",
        entityId: row.id,
        summary: `Revoked API key ${row.name}.`,
        after: { name: row.name, revoked: true },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not revoke the key." };
  }
  revalidatePath("/settings/api-keys");
  return { ok: true };
}
