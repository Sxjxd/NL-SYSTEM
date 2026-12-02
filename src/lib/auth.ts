import { cookies } from "next/headers";
import {
  SESSION_MAX_AGE_SEC,
  createSessionToken,
  readSessionUsername,
  safeEqual,
} from "@/lib/session-token";

const SESSION_COOKIE = "nl_session";

export function checkCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.AUTH_USERNAME ?? "admin";
  const expectedPass = process.env.AUTH_PASSWORD ?? "";
  if (!expectedPass) return false;
  return safeEqual(username, expectedUser) && safeEqual(password, expectedPass);
}

export async function createSession(username: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, await createSessionToken(username), {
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
  if (!cookieValue) return null;
  return readSessionUsername(cookieValue);
}
