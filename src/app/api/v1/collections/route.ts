import { requireApiKey } from "@/lib/api-auth";
import { prismaBase } from "@/lib/prisma";
import { pageResult, parsePage } from "@/lib/redact";

export async function GET(request: Request) {
  const auth = await requireApiKey(request, "catalog:read");
  if ("error" in auth) return auth.error;
  const { limit, offset } = parsePage(new URL(request.url).searchParams);
  const rows = await prismaBase.collection.findMany({
    where: { businessId: auth.key.businessId, published: true },
    orderBy: { position: "asc" },
    skip: offset,
    take: limit + 1,
    include: {
      products: {
        orderBy: { position: "asc" },
        include: {
          product: { select: { id: true, modelName: true, status: true, active: true } },
        },
      },
    },
  });
  const data = rows.map((collection) => ({
    id: collection.id,
    name: collection.name,
    products: collection.products
      .filter((row) => row.product.active && row.product.status === "ACTIVE")
      .map((row) => ({ id: row.product.id, name: row.product.modelName })),
  }));
  return Response.json(pageResult(data, limit, offset));
}
