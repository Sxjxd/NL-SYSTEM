import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { shopRoleLabels } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { AddPersonForm, EditMemberForm } from "./TeamForms";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  await requireCapability("team");
  const members = await prisma.membership.findMany({
    include: { user: { select: { name: true, email: true, username: true, active: true } } },
    orderBy: { createdAt: "asc" },
  });

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Team</PageTitle>
          <PageDescription>Who can sign in.</PageDescription>
        </div>
      </PageHeader>
      <div className="space-y-2">
        {members.map((member) => {
          const canSignIn = member.active && member.user.active;
          return (
            <div key={member.id} className="rounded-xl border border-zinc-200 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{member.user.name}</div>
                  <div className="text-xs text-zinc-500">{member.user.email ?? member.user.username}</div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge tone="success">{shopRoleLabels[member.role] ?? member.role}</Badge>
                  {canSignIn ? null : <Badge tone="neutral">Deactivated</Badge>}
                </div>
              </div>
              {member.role === "OWNER" ? null : (
                <EditMemberForm
                  membershipId={member.id}
                  name={member.user.name}
                  role={member.role}
                  active={canSignIn}
                />
              )}
            </div>
          );
        })}
      </div>
      <AddPersonForm />
    </Page>
  );
}
