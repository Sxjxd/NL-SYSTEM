import { requireCapability } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { colomboDay } from "@/lib/periods";
import { Page, PageDescription, PageHeader, PageTitle } from "@/components/ui/page";
import { StorefrontPanels } from "./StorefrontPanels";

export const dynamic = "force-dynamic";

export default async function StorefrontPage() {
  await requireCapability("storefront");
  const [products, collections, discounts, settings, business] = await Promise.all([
    prisma.product.findMany({
      where: { active: true },
      select: { id: true, brand: true, modelName: true, status: true },
      orderBy: [{ brand: "asc" }, { modelName: "asc" }],
    }),
    prisma.collection.findMany({
      orderBy: { position: "asc" },
      include: { products: { orderBy: { position: "asc" }, select: { productId: true } } },
    }),
    prisma.catalogDiscount.findMany({ orderBy: { name: "asc" } }),
    prisma.storefrontSettings.findFirst(),
    prisma.business.findFirst({ select: { name: true } }),
  ]);

  return (
    <Page>
      <PageHeader>
        <div>
          <PageTitle>Storefront</PageTitle>
          <PageDescription>Collections, discount codes, and the public shop name.</PageDescription>
        </div>
      </PageHeader>
      <StorefrontPanels
        products={products.map((product) => ({
          id: product.id,
          label: `${product.brand} ${product.modelName}${product.status === "DRAFT" ? " · Draft" : ""}`,
        }))}
        collections={collections.map((collection) => ({
          id: collection.id,
          name: collection.name,
          published: collection.published,
          productIds: collection.products.map((row) => row.productId),
        }))}
        collectionOptions={collections.map((collection) => ({ id: collection.id, name: collection.name }))}
        discounts={discounts.map((discount) => ({
          id: discount.id,
          name: discount.name,
          code: discount.code ?? "",
          kind: discount.kind,
          amount: discount.amount,
          collectionId: discount.collectionId ?? "",
          startsAt: discount.startsAt ? colomboDay(discount.startsAt) : "",
          endsAt: discount.endsAt ? colomboDay(new Date(discount.endsAt.getTime() - 1)) : "",
          active: discount.active,
        }))}
        shop={{
          publicName: settings?.publicName ?? business?.name ?? "",
          announcement: settings?.announcement ?? "",
          instagramHandle: settings?.instagramHandle ?? "",
          whatsappPhone: settings?.whatsappPhone ?? "",
        }}
      />
    </Page>
  );
}
