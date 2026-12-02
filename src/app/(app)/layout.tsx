import { AppShell } from "@/components/AppShell";
import { ensureCurrentMembership } from "@/lib/actor";
import { getDatabaseMode } from "@/lib/runtime";

export const preferredRegion = "hnd1";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await ensureCurrentMembership();
  const databaseMode = getDatabaseMode();
  return <AppShell databaseMode={databaseMode}>{children}</AppShell>;
}

