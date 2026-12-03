import { cookies } from "next/headers";
import { prismaBase } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import {
  SESSION_MAX_AGE_SEC,
  createSessionToken,
  readSession,
  safeEqual,
} from "@/lib/session-token";

const SESSION_COOKIE = "nl_session";

/** Staff sign in with their own password. The shared owner login still works. */
export async function authenticate(login: string, password: string): Promise<string | null> {
  const trimmed = login.trim();
  if (!trimmed || !password) return null;
  try {
    const user = await prismaBase.appUser.findFirst({
      where: {
        active: true,
        passwordHash: { not: null },
        OR: [{ username: trimmed }, { email: trimmed.toLowerCase() }],
      },
      include: { memberships: { where: { active: true }, take: 1 } },
    });
    if (
      user?.passwordHash &&
      user.memberships.length > 0 &&
      (await verifyPassword(password, user.passwordHash))
    ) {
      return user.username;
    }
  } catch {
    // The shared owner login still works when the user table cannot be read.
  }
  if (checkCredentials(trimmed, password)) return trimmed;
  return null;
}

export function checkCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.AUTH_USERNAME ?? "admin";
  const expectedPass = process.env.AUTH_PASSWORD ?? "";
  if (!expectedPass) return false;
  return safeEqual(username, expectedUser) && safeEqual(password, expectedPass);
}

export async function createSession(username: string): Promise<void> {
  const cookieStore = await cookies();
  let version = 0;
  try {
    const user = await prismaBase.appUser.findUnique({
      where: { username },
      select: { sessionVersion: true },
    });
    version = user?.sessionVersion ?? 0;
  } catch {
    version = 0;
  }
  cookieStore.set(SESSION_COOKIE, await createSessionToken(username, Date.now(), version), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE_SEC,
    path: "/",
  });
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSessionFromCookie(
  cookieValue: string | undefined,
): Promise<string | null> {
  const session = await readSession(cookieValue);
  return session?.username ?? null;
}
