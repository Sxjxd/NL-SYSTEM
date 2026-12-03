import { requireApiKey } from "@/lib/api-auth";
import { loadCatalogPage } from "@/lib/api-catalog";
import { pageResult, parsePage } from "@/lib/redact";

export async function GET(request: Request) {
  const auth = await requireApiKey(request, "catalog:read");
  if ("error" in auth) return auth.error;
  const { limit, offset } = parsePage(new URL(request.url).searchParams);
  const rows = await loadCatalogPage(auth.key.businessId, limit, offset);
  return Response.json(pageResult(rows, limit, offset));
}
