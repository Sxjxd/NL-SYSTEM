import { createHash, randomBytes } from "node:crypto";

export const apiScopes = ["catalog:read", "stock:read", "orders:write", "reports:read"] as const;

export type ApiScope = (typeof apiScopes)[number];

export function generateApiKey() {
  const secret = randomBytes(24).toString("base64url");
  const token = `nl_live_${secret}`;
  return {
    token,
    prefix: token.slice(0, 16),
    hash: hashApiKey(token),
  };
}

export function hashApiKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function apiError(code: string, message: string, status: number) {
  return Response.json({ error: { code, message } }, { status });
}
