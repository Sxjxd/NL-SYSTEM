/** Who may see cost, margin, and profit. Legacy MANAGER keeps the old allowance. */
const PROFIT_ROLES = new Set(["OWNER", "MANAGER"]);

export function canViewProfit(role: string | null | undefined) {
  return PROFIT_ROLES.has(role ?? "");
}

export const shopRoles = ["OWNER", "SALES_MANAGER", "MARKETING", "IT_EXECUTIVE"] as const;

export type ShopRole = (typeof shopRoles)[number];

export const shopRoleLabels: Record<string, string> = {
  OWNER: "Owner",
  SALES_MANAGER: "Sales manager",
  MARKETING: "Marketing",
  IT_EXECUTIVE: "IT executive",
  MANAGER: "Manager",
  STAFF: "Staff",
};

export type Capability =
  | "profit"
  | "sales"
  | "customers"
  | "expenses"
  | "purchases"
  | "stock"
  | "stockWrite"
  | "products"
  | "team"
  | "audit"
  | "backup";

const ROLE_CAPS: Record<string, Set<Capability>> = {
  OWNER: new Set([
    "profit",
    "sales",
    "customers",
    "expenses",
    "purchases",
    "stock",
    "stockWrite",
    "products",
    "team",
    "audit",
    "backup",
  ]),
  // Older rows. Treated like a sales manager who can still see profit, matching the previous check.
  MANAGER: new Set(["profit", "sales", "customers", "expenses", "stock", "stockWrite", "audit"]),
  STAFF: new Set(["stock"]),
  SALES_MANAGER: new Set(["sales", "customers", "stock", "stockWrite"]),
  MARKETING: new Set(["stock"]),
  IT_EXECUTIVE: new Set(["stock", "products"]),
};

export function roleAllows(role: string | null | undefined, capability: Capability) {
  return ROLE_CAPS[role ?? ""]?.has(capability) ?? false;
}

const PATH_CAPS: { prefix: string; capability: Capability }[] = [
  { prefix: "/settings", capability: "team" },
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
  { prefix: "/inventory/new", capability: "products" },
  { prefix: "/customers", capability: "customers" },
  { prefix: "/sales", capability: "sales" },
  { prefix: "/inventory", capability: "stock" },
];

export function capabilityForPath(pathname: string) {
  const match = PATH_CAPS.find(
    (rule) => pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`),
  );
  return match?.capability ?? null;
}

export function canVisit(role: string | null | undefined, pathname: string) {
  const capability = capabilityForPath(pathname);
  if (!capability) return role === "OWNER" || role === "SALES_MANAGER" || role === "MANAGER";
  return roleAllows(role, capability);
}

export function homeForRole(role: string | null | undefined) {
  if (roleAllows(role, "sales")) return "/dashboard";
  return "/inventory";
}
