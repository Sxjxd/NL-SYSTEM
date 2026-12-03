import { prismaBase, resolveBusinessId } from "@/lib/prisma";
import { apiError, hashApiKey } from "@/lib/api-auth";
import { stockPosition } from "@/lib/stock-ledger";

export async function GET(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return apiError("unauthorized", "Send the API key as a bearer token.", 401);

  const key = await prismaBase.apiKey.findFirst({
    where: { keyHash: hashApiKey(token), revokedAt: null },
  });
  if (!key || !key.scopes.includes("catalog:read")) {
    return apiError("forbidden", "This key cannot read the catalog.", 403);
  }

  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? "50") || 50));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? "0") || 0);
  const businessId = key.businessId;
  await resolveBusinessId();

  const products = await prismaBase.product.findMany({
    where: { businessId, status: "ACTIVE", active: true },
    orderBy: { modelName: "asc" },
    skip: offset,
    take: limit + 1,
    include: {
      variants: {
        where: { active: true },
        select: {
          sku: true,
          sizeLabel: true,
          color: true,
          targetPrice: true,
          movements: { select: { qtyDelta: true, reservedDelta: true } },
        },
      },
    },
  });
  const page = products.slice(0, limit);
  await prismaBase.apiKey.update({
    where: { id: key.id },
    data: { lastUsedAt: new Date() },
  });

  return Response.json({
    data: page.map((product) => ({
      id: product.id,
      brand: product.brand,
      name: product.modelName,
      category: product.category,
      status: product.status,
      variants: product.variants.map((variant) => ({
        sku: variant.sku,
        size: variant.sizeLabel,
        color: variant.color,
        price: variant.targetPrice,
        available: Math.max(0, stockPosition(variant.movements).available),
      })),
    })),
    page: {
      limit,
      offset,
      next: products.length > limit ? offset + limit : null,
    },
  });
}
