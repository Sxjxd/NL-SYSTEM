"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDenied, requireCapabilityAction } from "@/lib/access";
import { recordAudit } from "@/lib/audit-log";
import { discountIsValid, nextSlug } from "@/lib/storefront";
import { colomboMidnight, addCalendarDays } from "@/lib/periods";
import { prisma, resolveBusinessId } from "@/lib/prisma";

type State = { ok?: boolean; error?: string };

function dayStart(value: string) {
  return value ? colomboMidnight(value) : null;
}

function dayEnd(value: string) {
  return value ? colomboMidnight(addCalendarDays(value, 1)) : null;
}

export async function saveCollection(_prev: State, formData: FormData): Promise<State> {
  const actor = await requireCapabilityAction("storefront");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      id: z.string().optional(),
      name: z.string().trim().min(1).max(80),
      published: z.boolean(),
      productIds: z.array(z.string()).max(200),
    })
    .safeParse({
      id: String(formData.get("id") ?? "") || undefined,
      name: formData.get("name"),
      published: formData.get("published") === "on",
      productIds: formData.getAll("productId").map(String),
    });
  if (!parsed.success) return { error: "Enter a collection name." };

  try {
    await prisma.$transaction(async (tx) => {
      const existing = parsed.data.id
        ? await tx.collection.findFirst({ where: { id: parsed.data.id }, select: { id: true, slug: true } })
        : null;
      const businessId = await resolveBusinessId();
      const slugs = await tx.collection.findMany({ select: { slug: true } });
      const slug = existing?.slug ?? nextSlug(parsed.data.name, slugs.map((row) => row.slug));
      const collection = existing
        ? await tx.collection.update({
            where: { id: existing.id },
            data: { name: parsed.data.name, published: parsed.data.published },
          })
        : await tx.collection.create({
            data: { businessId, name: parsed.data.name, slug, published: parsed.data.published },
          });
      await tx.collectionProduct.deleteMany({ where: { collectionId: collection.id } });
      if (parsed.data.productIds.length > 0) {
        await tx.collectionProduct.createMany({
          data: parsed.data.productIds.map((productId, position) => ({
            businessId,
            collectionId: collection.id,
            productId,
            position,
          })),
        });
      }
      await recordAudit(tx, actor, {
        action: "collection.save",
        entityType: "Collection",
        entityId: collection.id,
        summary: `Saved collection ${parsed.data.name}.`,
        after: { name: parsed.data.name, published: parsed.data.published, products: parsed.data.productIds.length },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the collection." };
  }
  revalidatePath("/storefront");
  return { ok: true };
}

const discountSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(80),
  code: z.string().trim().max(40).optional(),
  kind: z.enum(["PERCENT", "FIXED_LKR"]),
  amount: z.coerce.number().int(),
  collectionId: z.string().optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  active: z.boolean(),
});

export async function saveDiscount(_prev: State, formData: FormData): Promise<State> {
  const actor = await requireCapabilityAction("storefront");
  if (isDenied(actor)) return actor;
  const parsed = discountSchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name"),
    code: String(formData.get("code") ?? ""),
    kind: formData.get("kind"),
    amount: formData.get("amount"),
    collectionId: String(formData.get("collectionId") ?? "") || undefined,
    startsAt: String(formData.get("startsAt") ?? ""),
    endsAt: String(formData.get("endsAt") ?? ""),
    active: formData.get("active") === "on",
  });
  if (!parsed.success) return { error: "Check the discount and try again." };
  const code = parsed.data.code?.trim().toUpperCase() || null;
  if (
    !discountIsValid({
      kind: parsed.data.kind,
      amount: parsed.data.amount,
      startsAt: parsed.data.startsAt || null,
      endsAt: parsed.data.endsAt || null,
    })
  ) {
    return { error: "Percent must be 1–100, a fixed amount at least LKR 1, and the end date on or after the start." };
  }
  try {
    await prisma.$transaction(async (tx) => {
      const data = {
        name: parsed.data.name,
        code,
        kind: parsed.data.kind,
        amount: parsed.data.amount,
        collectionId: parsed.data.collectionId || null,
        startsAt: dayStart(parsed.data.startsAt ?? ""),
        endsAt: dayEnd(parsed.data.endsAt ?? ""),
        active: parsed.data.active,
      };
      const row = parsed.data.id
        ? await tx.catalogDiscount.update({ where: { id: parsed.data.id }, data })
        : await tx.catalogDiscount.create({ data: { ...data, businessId: await resolveBusinessId() } });
      await recordAudit(tx, actor, {
        action: "discount.save",
        entityType: "CatalogDiscount",
        entityId: row.id,
        summary: `Saved discount ${parsed.data.name}${code ? ` (${code})` : ""}.`,
        after: { name: parsed.data.name, code, kind: parsed.data.kind, amount: parsed.data.amount, active: parsed.data.active },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the discount." };
  }
  revalidatePath("/storefront");
  return { ok: true };
}

export async function saveStorefront(_prev: State, formData: FormData): Promise<State> {
  const actor = await requireCapabilityAction("storefront");
  if (isDenied(actor)) return actor;
  const parsed = z
    .object({
      publicName: z.string().trim().min(1).max(80),
      announcement: z.string().trim().max(240).optional(),
      instagramHandle: z.string().trim().max(40).optional(),
      whatsappPhone: z.string().trim().max(30).optional(),
    })
    .safeParse({
      publicName: formData.get("publicName"),
      announcement: String(formData.get("announcement") ?? ""),
      instagramHandle: String(formData.get("instagramHandle") ?? ""),
      whatsappPhone: String(formData.get("whatsappPhone") ?? ""),
    });
  if (!parsed.success) return { error: "Enter the public shop name." };
  try {
    await prisma.$transaction(async (tx) => {
      const businessId = (await tx.business.findFirst({ select: { id: true } }))?.id;
      if (!businessId) throw new Error("Shop not found.");
      await tx.storefrontSettings.upsert({
        where: { businessId },
        create: { businessId, ...blankToNull(parsed.data) },
        update: blankToNull(parsed.data),
      });
      await recordAudit(tx, actor, {
        action: "storefront.save",
        entityType: "StorefrontSettings",
        entityId: businessId,
        summary: `Saved shop info for ${parsed.data.publicName}.`,
        after: { publicName: parsed.data.publicName },
      });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save shop info." };
  }
  revalidatePath("/storefront");
  return { ok: true };
}

function blankToNull(input: {
  publicName: string;
  announcement?: string;
  instagramHandle?: string;
  whatsappPhone?: string;
}) {
  return {
    publicName: input.publicName,
    announcement: input.announcement || null,
    instagramHandle: input.instagramHandle || null,
    whatsappPhone: input.whatsappPhone || null,
  };
}
