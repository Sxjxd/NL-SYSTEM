import { createHash, randomBytes } from "node:crypto";
import { prismaBase } from "@/lib/prisma";

export const apiScopes = ["catalog:read", "stock:read", "orders:write", "reports:read"] as const;

export type ApiScope = (typeof apiScopes)[number];

export function generateApiKey() {
  const secret = randomBytes(24).toString("base64url");
  const token = `nl_live_${secret}`;
  return {
    token,
    prefix: token.slice(0, 12),
    hash: hashApiKey(token),
  };
}

export function hashApiKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function apiError(code: string, message: string, status: number, headers?: HeadersInit) {
  return Response.json({ error: { code, message } }, { status, headers });
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const rateBuckets = new Map<string, { count: number; start: number }>();

export function checkApiRateLimit(keyId: string, now = Date.now()) {
  const bucket = rateBuckets.get(keyId);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    rateBuckets.set(keyId, { count: 1, start: now });
    return { ok: true as const };
  }
  if (bucket.count >= RATE_MAX) {
    return {
      ok: false as const,
      retryAfterSec: Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - bucket.start)) / 1000)),
    };
  }
  bucket.count += 1;
  return { ok: true as const };
}

export async function requireApiKey(request: Request, scope: ApiScope) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    return { error: apiError("unauthorized", "Send a valid API key as a bearer token.", 401) };
  }
  const key = await prismaBase.apiKey.findFirst({
    where: { keyHash: hashApiKey(token), revokedAt: null },
  });
  if (!key) {
    return { error: apiError("unauthorized", "Send a valid API key as a bearer token.", 401) };
  }
  const limit = checkApiRateLimit(key.id);
  if (!limit.ok) {
    return {
      error: apiError("invalid", "Check the query and try again.", 429, {
        "Retry-After": String(limit.retryAfterSec),
      }),
    };
  }
  if (!key.scopes.includes(scope)) {
    return { error: apiError("forbidden", "This key cannot do that.", 403) };
  }
  await prismaBase.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return { key };
}
