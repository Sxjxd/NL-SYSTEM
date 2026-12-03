import { requireApiKey } from "@/lib/api-auth";
import { loadApiShopSnapshot } from "@/lib/sales-report-data";

export async function GET(request: Request) {
  const auth = await requireApiKey(request, "reports:read");
  if ("error" in auth) return auth.error;
  const snapshot = await loadApiShopSnapshot(auth.key.businessId);
  return Response.json(snapshot.attention);
}
