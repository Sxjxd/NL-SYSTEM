import { requireApiKey } from "@/lib/api-auth";
import { prismaBase } from "@/lib/prisma";
import { pageResult, parsePage } from "@/lib/redact";

export async function GET(request: Request) {
  const auth = await requireApiKey(request, "catalog:read");
  if ("error" in auth) return auth.error;
  const now = new Date();
  const { limit, offset } = parsePage(new URL(request.url).searchParams);
  const rows = await prismaBase.catalogDiscount.findMany({
    where: {
      businessId: auth.key.businessId,
      active: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    orderBy: { name: "asc" },
    skip: offset,
    take: limit + 1,
    select: { id: true, name: true, code: true, kind: true, amount: true, collectionId: true },
  });
  return Response.json(pageResult(rows, limit, offset));
}
