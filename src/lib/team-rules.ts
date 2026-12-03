export function canDeactivate(
  actorUserId: string | null,
  membership: { userId: string; role: string },
  activeOwnerCount: number,
) {
  if (membership.role !== "OWNER") return true;
  if (activeOwnerCount <= 1) return false;
  if (actorUserId && actorUserId === membership.userId) return false;
  return false;
}

export function canDemote(
  actorUserId: string | null,
  membership: { userId: string; role: string },
  nextRole: string,
) {
  if (membership.role === "OWNER" && nextRole !== "OWNER") return false;
  if (actorUserId && actorUserId === membership.userId && membership.role === "OWNER" && nextRole !== "OWNER") {
    return false;
  }
  if (nextRole === "OWNER" && membership.role !== "OWNER") return false;
  return true;
}
