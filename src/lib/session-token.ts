const encoder = new TextEncoder();

export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;
export const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SEC * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export function sessionIsCurrent(issuedAt: number, now = Date.now()) {
  if (!Number.isFinite(issuedAt)) return false;
  if (issuedAt > now + CLOCK_SKEW_MS) return false;
  return now - issuedAt <= SESSION_MAX_AGE_MS;
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (process.env.AUTH_PASSWORD) {
    if (!secret || secret === "change-me-in-production") {
      throw new Error(
        "AUTH_SECRET must be set to a strong random value when AUTH_PASSWORD is enabled.",
      );
    }
    return secret;
  }
  return secret || "dev-auth-disabled";
}

function bytesToHex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sign(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return bytesToHex(signature);
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function base64UrlEncode(value: string) {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  return atob(padded);
}

export async function createLegacySessionToken(username: string, issuedAt = Date.now()) {
  const payload = `${username}:${issuedAt}`;
  const sig = await sign(payload);
  return base64UrlEncode(`${payload}:${sig}`);
}

export async function createSessionToken(
  username: string,
  issuedAt = Date.now(),
  version = 0,
) {
  const payload = `v2:${username}:${version}:${issuedAt}`;
  const sig = await sign(payload);
  return base64UrlEncode(`${payload}:${sig}`);
}

export async function readSession(
  token: string | undefined,
  now = Date.now(),
): Promise<{ username: string; version: number } | null> {
  if (!token) return null;
  try {
    const decoded = base64UrlDecode(token);
    const lastColon = decoded.lastIndexOf(":");
    if (lastColon < 0) return null;
    const payload = decoded.slice(0, lastColon);
    const sig = decoded.slice(lastColon + 1);
    const expected = await sign(payload);
    if (!safeEqual(sig, expected)) return null;

    if (payload.startsWith("v2:")) {
      const rest = payload.slice(3);
      const issuedSep = rest.lastIndexOf(":");
      const versionSep = rest.lastIndexOf(":", issuedSep - 1);
      if (versionSep <= 0 || issuedSep <= versionSep) return null;
      const username = rest.slice(0, versionSep);
      const version = Number(rest.slice(versionSep + 1, issuedSep));
      const issuedAt = Number(rest.slice(issuedSep + 1));
      if (!username || !Number.isInteger(version) || version < 0 || !sessionIsCurrent(issuedAt, now)) {
        return null;
      }
      return { username, version };
    }

    const issuedAtSep = payload.lastIndexOf(":");
    if (issuedAtSep <= 0) return null;
    const username = payload.slice(0, issuedAtSep);
    const issuedAt = Number(payload.slice(issuedAtSep + 1));
    if (!username || !sessionIsCurrent(issuedAt, now)) return null;
    return { username, version: 0 };
  } catch {
    return null;
  }
}

export async function readSessionUsername(
  token: string,
  now = Date.now(),
): Promise<string | null> {
  const session = await readSession(token, now);
  return session?.username ?? null;
}
