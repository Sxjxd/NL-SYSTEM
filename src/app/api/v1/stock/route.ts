import { apiError, requireApiKey } from "@/lib/api-auth";
import { prismaBase } from "@/lib/prisma";
import { stockPosition } from "@/lib/stock-ledger";

export async function GET(request: Request) {
  const auth = await requireApiKey(request, "stock:read");
  if ("error" in auth) return auth.error;
  const sku = new URL(request.url).searchParams.get("sku")?.trim() ?? "";
  if (!sku) return apiError("invalid", "Check the query and try again.", 400);
  const variant = await prismaBase.variant.findFirst({
    where: { businessId: auth.key.businessId, sku, active: true },
    select: { sku: true, movements: { select: { qtyDelta: true, reservedDelta: true } } },
  });
  if (!variant) return apiError("not_found", "SKU not found.", 404);
  const position = stockPosition(variant.movements);
  return Response.json({
    sku: variant.sku,
    onHand: position.onHand,
    reserved: position.reserved,
    available: Math.max(0, position.available),
  });
}
