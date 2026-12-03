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
  if (!actor.active) throw new AccessError("This account is deactivated.");
  if (!roleAllows(actor.role, capability)) throw new AccessError();
  return actor;
}
