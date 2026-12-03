import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey } from "@/lib/api-auth";
import { changedFields } from "@/lib/audit";
import { sanitizeAuditPayload } from "@/lib/audit-log";
import { idempotencyDecision } from "@/lib/idempotency";

describe("activity diff", () => {
  it("keeps only the fields that changed", () => {
    expect(changedFields({ price: 100, name: "Boot" }, { price: 120, name: "Boot" })).toEqual({
      before: { price: 100 },
      after: { price: 120 },
    });
  });

  it("drops secrets from an audit payload", () => {
    expect(sanitizeAuditPayload({ price: 1, password: "x", keyHash: "y" })).toEqual({ price: 1 });
  });
});

describe("idempotency", () => {
  it("returns fresh, replay, and conflict", () => {
    expect(idempotencyDecision(null, "abc")).toEqual({ kind: "fresh" });
    expect(
      idempotencyDecision({ requestHash: "abc", responseCode: 200, response: { ok: true } }, "abc"),
    ).toEqual({ kind: "replay", responseCode: 200, response: { ok: true } });
    expect(
      idempotencyDecision({ requestHash: "abc", responseCode: 200, response: { ok: true } }, "def"),
    ).toEqual({ kind: "conflict" });
  });
});

describe("api keys", () => {
  it("hashes the secret and keeps a 12 character prefix", () => {
    const key = generateApiKey();
    expect(key.token.startsWith("nl_live_")).toBe(true);
    expect(key.prefix.length).toBe(12);
    expect(key.token.includes(key.hash)).toBe(false);
    expect(hashApiKey(key.token)).toBe(key.hash);
    expect(hashApiKey(key.token)).toBe(hashApiKey(key.token));
  });
});

describe("audit migration", () => {
  it("rejects updates with an append-only trigger", () => {
    const sql = readFileSync(
      "prisma/migrations/20261203030000_roles_audit_catalog/migration.sql",
      "utf8",
    );
    expect(sql).toContain("audit_log_no_update");
    expect(sql).toContain("AuditLog is append-only");
  });
});
