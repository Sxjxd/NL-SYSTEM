import { afterEach, describe, expect, it } from "vitest";
import { createLegacySessionToken, createSessionToken, readSession } from "@/lib/session-token";
import { hashPassword, verifyPassword } from "@/lib/password";

const originalPassword = process.env.AUTH_PASSWORD;
const originalSecret = process.env.AUTH_SECRET;

afterEach(() => {
  process.env.AUTH_PASSWORD = originalPassword;
  process.env.AUTH_SECRET = originalSecret;
});

describe("session versions", () => {
  it("reads an old token as version 0 and a v2 token as its version", async () => {
    process.env.AUTH_PASSWORD = "test-password";
    process.env.AUTH_SECRET = "test-secret-value";
    const issuedAt = 1_700_000_000_000;
    const now = issuedAt + 1000;
    const legacy = await createLegacySessionToken("admin", issuedAt);
    await expect(readSession(legacy, now)).resolves.toEqual({ username: "admin", version: 0 });
    const current = await createSessionToken("admin", issuedAt, 3);
    await expect(readSession(current, now)).resolves.toEqual({ username: "admin", version: 3 });
    process.env.AUTH_SECRET = "other-secret-value";
    await expect(readSession(current, now)).resolves.toBeNull();
  });
});

describe("password hashes", () => {
  it("accepts the previous layout and writes the options into the new layout", async () => {
    const next = await hashPassword("correct horse");
    expect(next.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse", next)).toBe(true);
    expect(await verifyPassword("wrong", next)).toBe(false);
    const salt = "abc123";
    const { scryptSync } = await import("node:crypto");
    const old = `scrypt$${salt}$${scryptSync("correct horse", salt, 32).toString("hex")}`;
    expect(await verifyPassword("correct horse", old)).toBe(true);
  });
});
