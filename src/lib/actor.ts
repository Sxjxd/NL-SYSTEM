import { cookies } from "next/headers";
import { readSession } from "@/lib/session-token";
import { prismaBase, resolveBusinessId } from "@/lib/prisma";

export type Actor = {
  userId: string | null;
  username: string;
  name: string;
  role: string;
  active: boolean;
  sessionVersion: number;
};

const devOwner: Actor = {
  userId: null,
  username: "local-dev",
  name: "Owner",
  role: "OWNER",
  active: true,
  sessionVersion: 0,
};

const inactiveActor: Actor = {
  userId: null,
  username: "",
  name: "",
  role: "",
  active: false,
  sessionVersion: 0,
};

export async function currentActor(): Promise<Actor> {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return { ...devOwner, username: "", name: "Owner" };
  }
  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") return inactiveActor;
    return devOwner;
  }

  const jar = await cookies();
  const session = await readSession(jar.get("nl_session")?.value);
  const username =
    session?.username ??
    (process.env.AUTH_PASSWORD ? "" : process.env.AUTH_USERNAME?.trim() || "local-dev");
  if (!username) return inactiveActor;

  const businessId = await resolveBusinessId();
  const user = await prismaBase.appUser.findUnique({
    where: { username },
    include: { memberships: { where: { businessId } } },
  });

  if (!session && !process.env.AUTH_PASSWORD && process.env.NODE_ENV !== "production") {
    const membership = user?.memberships[0];
    return {
      userId: user?.id ?? null,
      username,
      name: user?.name ?? username,
      role: membership?.role ?? "OWNER",
      active: true,
      sessionVersion: user?.sessionVersion ?? 0,
    };
  }

  if (!user || user.active === false) {
    return {
      userId: user?.id ?? null,
      username,
      name: user?.name ?? username,
      role: "",
      active: false,
      sessionVersion: user?.sessionVersion ?? 0,
    };
  }

  const membership = user.memberships[0];
  if (!membership || membership.active === false) {
    return {
      userId: user.id,
      username,
      name: user.name,
      role: "",
      active: false,
      sessionVersion: user.sessionVersion,
    };
  }

  const tokenVersion = session?.version ?? 0;
  if (tokenVersion !== user.sessionVersion) {
    return {
      userId: user.id,
      username,
      name: user.name,
      role: "",
      active: false,
      sessionVersion: user.sessionVersion,
    };
  }

  return {
    userId: user.id,
    username,
    name: user.name,
    role: membership.role,
    active: true,
    sessionVersion: user.sessionVersion,
  };
}

const ensured = new Set<string>();

/**
 * The shared env login is still the owner. Only that username is created here,
 * and an existing membership is never rewritten.
 */
export async function ensureCurrentMembership() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.DATABASE_URL) return;

  const jar = await cookies();
  const session = await readSession(jar.get("nl_session")?.value);
  const username =
    session?.username ??
    (process.env.AUTH_PASSWORD ? null : process.env.AUTH_USERNAME?.trim() || "local-dev");
  if (!username) return;
  if (process.env.AUTH_PASSWORD) {
    const ownerName = process.env.AUTH_USERNAME?.trim() || "admin";
    if (username !== ownerName) return;
  }

  const businessId = await resolveBusinessId();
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
