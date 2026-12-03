import { currentActor, type Actor } from "@/lib/actor";
import { roleAllows, type Capability } from "@/lib/permissions";

export class AccessError extends Error {
  constructor(message = "You do not have access to this.") {
    super(message);
    this.name = "AccessError";
  }
}

export async function requireCapability(capability: Capability): Promise<Actor> {
  const actor = await currentActor();
  if (process.env.NEXT_PHASE === "phase-production-build") return actor;
  if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") return actor;
  if (!actor.active || !actor.userId) {
    throw new AccessError("This account is deactivated.");
  }
  if (!roleAllows(actor.role, capability)) throw new AccessError();
  return actor;
}

export async function requireCapabilityAction(
  capability: Capability,
): Promise<Actor | { error: string }> {
  try {
    return await requireCapability(capability);
  } catch (error) {
    if (error instanceof AccessError) return { error: error.message };
    throw error;
  }
}

export function isDenied(result: Actor | { error: string }): result is { error: string } {
  return "error" in result && typeof result.error === "string" && !("role" in result);
}

export function accessDeniedResponse(error: unknown) {
  if (error instanceof AccessError) {
    return Response.json({ error: "You do not have access to this." }, { status: 403 });
  }
  return null;
}
