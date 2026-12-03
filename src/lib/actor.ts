import { cookies } from "next/headers";
import { getSessionFromCookie } from "@/lib/auth";
import { prismaBase, resolveBusinessId } from "@/lib/prisma";

export type Actor = {
  userId: string | null;
  username: string;
  name: string;
  role: string;
  active: boolean;
};

const emptyActor: Actor = {
  userId: null,
  username: "",
  name: "Owner",
  role: "OWNER",
  active: true,
};

export async function currentActor(): Promise<Actor> {
  if (process.env.NEXT_PHASE === "phase-production-build" || !process.env.DATABASE_URL) {
    return emptyActor;
  }
  const businessId = await resolveBusinessId();
  const jar = await cookies();
  const sessionUser = await getSessionFromCookie(jar.get("nl_session")?.value);
  const username =
    sessionUser ??
    (process.env.AUTH_PASSWORD ? "" : process.env.AUTH_USERNAME?.trim() || "local-dev");
  if (!username) return { ...emptyActor, active: false };

  const user = await prismaBase.appUser.findUnique({
    where: { username },
    include: { memberships: { where: { businessId } } },
  });
  const membership = user?.memberships[0];
  return {
    userId: user?.id ?? null,
    username,
    name: user?.name ?? username,
    role: membership?.role ?? "OWNER",
    active: Boolean(user?.active !== false && membership?.active !== false),
  };
}

const ensured = new Set<string>();

/**
 * The shared env login is still the only gate. The first time that username
 * is seen, record them as OWNER of the current business so roles have a row
 * to grow from. Later staff accounts must not be created through this path.
 */
export async function ensureCurrentMembership() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.DATABASE_URL) return;

  const businessId = await resolveBusinessId();
  const jar = await cookies();
  const sessionUser = await getSessionFromCookie(jar.get("nl_session")?.value);
  const username =
    sessionUser ??
    (process.env.AUTH_PASSWORD ? null : process.env.AUTH_USERNAME?.trim() || "local-dev");
  if (!username) return;

  const cacheKey = `${businessId}:${username}`;
  if (ensured.has(cacheKey)) return;

  const user = await prismaBase.appUser.upsert({
    where: { username },
    update: {},
    create: { username, name: username },
  });

  await prismaBase.membership.upsert({
    where: { businessId_userId: { businessId, userId: user.id } },
    update: {},
    create: { businessId, userId: user.id, role: "OWNER" },
  });

  ensured.add(cacheKey);
}
