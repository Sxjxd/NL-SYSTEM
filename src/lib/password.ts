import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const N = 16384;
const R = 8;
const P = 1;

function derive(password: string, salt: string, options?: { N: number; r: number; p: number }) {
  return new Promise<Buffer>((resolve, reject) => {
    const done = (error: Error | null, key: Buffer) => (error ? reject(error) : resolve(key));
    if (options) scryptCallback(password, salt, 32, options, done);
    else scryptCallback(password, salt, 32, done);
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await derive(password, salt, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt") return false;

  let salt = "";
  let hex = "";
  let options: { N: number; r: number; p: number } | undefined;
  if (parts.length === 3) {
    salt = parts[1] ?? "";
    hex = parts[2] ?? "";
  } else if (parts.length === 6) {
    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n < 2 || r < 1 || p < 1) {
      return false;
    }
    options = { N: n, r, p };
    salt = parts[4] ?? "";
    hex = parts[5] ?? "";
  } else {
    return false;
  }
  if (!salt || !hex) return false;

  const derived = await derive(password, salt, options);
  const expected = Buffer.from(hex, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}
