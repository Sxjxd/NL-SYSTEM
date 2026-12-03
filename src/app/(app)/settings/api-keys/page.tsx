import { Badge } from "@/components/ui/badge";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { Table, TBody, TD, TH, THead } from "@/components/ui/table";
import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { CreateKeyForm, RevokeKeyButton } from "./ApiKeyForms";

export const dynamic = "force-dynamic";

function colomboStamp(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default async function ApiKeysPage() {
  await requireCapability("apiKeys");
  const keys = await prisma.apiKey.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>API keys</PageTitle>
          <PageDescription>Hashed keys for the shop assistant. The full key is shown once.</PageDescription>
        </div>
      </PageHeader>
      <CreateKeyForm />
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <Table>
          <THead>
            <tr>
              <TH>Name</TH>
              <TH>Prefix</TH>
              <TH>Scopes</TH>
              <TH>Created</TH>
              <TH>Last used</TH>
              <TH />
            </tr>
          </THead>
          <TBody>
            {keys.length === 0 ? (
              <tr>
                <TD colSpan={6} className="text-sm text-zinc-500">
                  No keys yet.
                </TD>
              </tr>
            ) : (
              keys.map((key) => (
                <tr key={key.id}>
                  <TD className="font-medium">{key.name}</TD>
                  <TD className="font-mono text-xs">{key.prefix}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {key.scopes.map((scope) => (
                        <Badge key={scope} tone="neutral">
                          {scope}
                        </Badge>
                      ))}
                    </div>
                  </TD>
                  <TD className="whitespace-nowrap text-xs text-zinc-500">{colomboStamp(key.createdAt)}</TD>
                  <TD className="whitespace-nowrap text-xs text-zinc-500">
                    {key.revokedAt ? "Revoked" : key.lastUsedAt ? colomboStamp(key.lastUsedAt) : "Never"}
                  </TD>
                  <TD align="right">
                    {key.revokedAt ? null : <RevokeKeyButton id={key.id} name={key.name} />}
                  </TD>
                </tr>
              ))
            )}
          </TBody>
        </Table>
      </div>
    </Page>
  );
}
