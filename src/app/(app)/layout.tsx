import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { currentActor, ensureCurrentMembership } from "@/lib/actor";
import { canVisit, homeForRole } from "@/lib/permissions";
import { getDatabaseMode } from "@/lib/runtime";

export const preferredRegion = "hnd1";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await ensureCurrentMembership();
  const actor = await currentActor();
  const pathname = (await headers()).get("x-pathname") ?? "";
  if (!actor.active) redirect("/login?error=1");
  if (pathname && !canVisit(actor.role, pathname)) redirect(homeForRole(actor.role));
  const databaseMode = getDatabaseMode();
  return (
    <AppShell databaseMode={databaseMode} role={actor.role}>
      {children}
    </AppShell>
  );
}

