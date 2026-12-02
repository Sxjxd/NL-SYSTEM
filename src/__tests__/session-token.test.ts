import { afterEach, describe, expect, it } from "vitest";
import {
  SESSION_MAX_AGE_MS,
  createSessionToken,
  readSessionUsername,
  sessionIsCurrent,
} from "@/lib/session-token";

const originalPassword = process.env.AUTH_PASSWORD;
const originalSecret = process.env.AUTH_SECRET;

afterEach(() => {
  process.env.AUTH_PASSWORD = originalPassword;
  process.env.AUTH_SECRET = originalSecret;
});

describe("session tokens", () => {
  it("accepts a token inside the 30 day window", async () => {
    process.env.AUTH_PASSWORD = "test-password";
    process.env.AUTH_SECRET = "test-secret-value";
    const issuedAt = Date.now() - 1000;
    const token = await createSessionToken("owner", issuedAt);
    await expect(readSessionUsername(token, issuedAt + 1000)).resolves.toBe("owner");
  });

  it("rejects an expired token even if the cookie is still presented", async () => {
    process.env.AUTH_PASSWORD = "test-password";
    process.env.AUTH_SECRET = "test-secret-value";
    const issuedAt = Date.now() - SESSION_MAX_AGE_MS - 1000;
    const token = await createSessionToken("owner", issuedAt);
    await expect(readSessionUsername(token, Date.now())).resolves.toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    process.env.AUTH_PASSWORD = "test-password";
    process.env.AUTH_SECRET = "test-secret-value";
    const token = await createSessionToken("owner");
    process.env.AUTH_SECRET = "other-secret-value";
    await expect(readSessionUsername(token)).resolves.toBeNull();
  });

  it("rejects timestamps in the future", () => {
    expect(sessionIsCurrent(Date.now() + 10 * 60 * 1000)).toBe(false);
  });
});
