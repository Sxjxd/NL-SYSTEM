/** Roles that may see cost, margin, and profit. Phase 6 will pass the signed-in role. */
const PROFIT_ROLES = new Set(["OWNER", "MANAGER"]);

export function canViewProfit(role: string | null | undefined) {
  return PROFIT_ROLES.has(role ?? "");
}
