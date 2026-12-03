import { createHash } from "node:crypto";

export function requestHash(body: string) {
  return createHash("sha256").update(body).digest("hex");
}

export function idempotencyDecision(
  stored: { requestHash: string; responseCode: number; response: unknown } | null,
  hash: string,
):
  | { kind: "fresh" }
  | { kind: "replay"; responseCode: number; response: unknown }
  | { kind: "conflict" } {
  if (!stored) return { kind: "fresh" };
  if (stored.requestHash !== hash) return { kind: "conflict" };
  return { kind: "replay", responseCode: stored.responseCode, response: stored.response };
}
