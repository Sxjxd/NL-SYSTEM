/** One allow-list for pages, actions, and navigation. Cost and profit are `profit`. */

export type Capability =
  | "profit"
  | "sales"
  | "customers"
  | "expenses"
  | "purchases"
  | "stockRead"
  | "stockWrite"
  | "catalogRead"
  | "catalogWrite"
  | "storefront"
  | "team"
  | "audit"
  | "backup"
  | "apiKeys";

export type InventoryMode = "owner" | "catalog" | "floor" | "shop";

const ROLE_CAPS: Record<string, Set<Capability>> = {
  OWNER: new Set([
    "profit",
    "sales",
    "customers",
    "expenses",
    "purchases",
    "stockRead",
    "stockWrite",
    "catalogRead",
    "catalogWrite",
    "storefront",
    "team",
    "audit",
    "backup",
    "apiKeys",
  ]),
  SALES_MANAGER: new Set([
    "sales",
    "customers",
    "stockRead",
    "stockWrite",
    "catalogRead",
  ]),
  MARKETING: new Set(["stockRead", "catalogRead"]),
  IT_EXECUTIVE: new Set(["stockRead", "catalogRead", "catalogWrite", "storefront"]),
  MANAGER: new Set([
    "profit",
    "sales",
    "customers",
    "expenses",
    "stockRead",
    "stockWrite",
    "catalogRead",
  ]),
  STAFF: new Set(["stockRead", "catalogRead"]),
};

export const shopRoles = ["OWNER", "SALES_MANAGER", "MARKETING", "IT_EXECUTIVE", "STAFF"] as const;

export type ShopRole = (typeof shopRoles)[number];

export const assignableRoles = ["SALES_MANAGER", "MARKETING", "IT_EXECUTIVE", "STAFF"] as const;

export const shopRoleLabels: Record<string, string> = {
  OWNER: "Owner",
  SALES_MANAGER: "Sales manager",
  MARKETING: "Marketing",
  IT_EXECUTIVE: "IT executive",
  MANAGER: "Manager",
  STAFF: "Staff",
};

export function roleAllows(role: string | null | undefined, capability: Capability) {
  return ROLE_CAPS[role ?? ""]?.has(capability) ?? false;
}

export function canViewProfit(role: string | null | undefined) {
  return roleAllows(role, "profit");
}

const EDIT_PATH = /^\/inventory\/[^/]+\/edit\/?$/;

const PATH_RULES: { prefix: string; capability: Capability }[] = [
  { prefix: "/settings/api-keys", capability: "apiKeys" },
  { prefix: "/settings", capability: "team" },
  { prefix: "/storefront", capability: "storefront" },
  { prefix: "/activity", capability: "audit" },
  { prefix: "/backup", capability: "backup" },
  { prefix: "/import", capability: "backup" },
  { prefix: "/expenses", capability: "expenses" },
  { prefix: "/insights", capability: "profit" },
  { prefix: "/reports", capability: "sales" },
  { prefix: "/dashboard", capability: "sales" },
  { prefix: "/inventory/purchase-orders", capability: "purchases" },
  { prefix: "/inventory/receive", capability: "purchases" },
  { prefix: "/inventory/suppliers", capability: "purchases" },
  { prefix: "/inventory/stock-ins", capability: "purchases" },
  { prefix: "/inventory/adjust", capability: "stockWrite" },
  { prefix: "/inventory/new", capability: "catalogWrite" },
  { prefix: "/customers", capability: "customers" },
  { prefix: "/sales", capability: "sales" },
  { prefix: "/invoices", capability: "sales" },
  { prefix: "/inventory", capability: "stockRead" },
];

export function capabilityForPath(pathname: string): Capability | null {
  if (EDIT_PATH.test(pathname)) return "catalogWrite";
  const match = PATH_RULES.find(
    (rule) => pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`),
  );
  return match?.capability ?? null;
}

export function canVisit(role: string | null | undefined, pathname: string) {
  const capability = capabilityForPath(pathname);
  if (!capability) return role === "OWNER";
  return roleAllows(role, capability);
}

export function homeForRole(role: string | null | undefined) {
  if (roleAllows(role, "sales")) return "/dashboard";
  return "/inventory";
}

export function inventoryMode(role: string | null | undefined): InventoryMode {
  if (roleAllows(role, "profit")) return "owner";
  if (roleAllows(role, "catalogWrite")) return "catalog";
  if (role === "MARKETING" || role === "STAFF") return "floor";
  return "shop";
}
