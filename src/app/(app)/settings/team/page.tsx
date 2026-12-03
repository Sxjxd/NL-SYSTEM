import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/access";
import { shopRoleLabels, shopRoles } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { TeamForms } from "./TeamForms";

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
          <PageDescription>People who can sign in, and what each one is allowed to do.</PageDescription>
        </div>
      </PageHeader>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {shopRoles.map((role) => (
          <div key={role} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
            <div className="text-sm font-semibold">{shopRoleLabels[role]}</div>
            <div className="mt-1 text-xs text-zinc-500">{roleHint(role)}</div>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        {members.map((member) => (
          <div key={member.id} className="rounded-xl border border-zinc-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-medium">{member.user.name}</div>
                <div className="text-xs text-zinc-500">{member.user.email ?? member.user.username}</div>
              </div>
              <Badge tone={member.active && member.user.active ? "success" : "neutral"}>
                {member.active && member.user.active ? shopRoleLabels[member.role] ?? member.role : "Deactivated"}
              </Badge>
            </div>
            {member.role === "OWNER" ? null : (
              <TeamForms
                mode="edit"
                membershipId={member.id}
                role={member.role}
                active={member.active}
              />
            )}
          </div>
        ))}
      </div>
      <TeamForms mode="add" />
    </Page>
  );
}

function roleHint(role: string) {
  if (role === "OWNER") return "The whole shop, including profit and cost.";
  if (role === "SALES_MANAGER") return "Sales, customers, and stock. No cost or profit.";
  if (role === "MARKETING") return "What is available in the shop. No money or customers.";
  return "Products, photos, sell prices, and draft or active. No cost or supplier payments.";
}
