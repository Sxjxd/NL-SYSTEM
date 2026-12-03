import { apiError, requireApiKey } from "@/lib/api-auth";
import { loadCatalogProduct } from "@/lib/api-catalog";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiKey(request, "catalog:read");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const product = await loadCatalogProduct(auth.key.businessId, id);
  if (!product) return apiError("not_found", "Product not found.", 404);
  return Response.json(product);
}
