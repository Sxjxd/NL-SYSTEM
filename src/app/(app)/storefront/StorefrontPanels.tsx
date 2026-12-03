"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { saveCollection, saveDiscount, saveStorefront } from "./actions";

type ProductOption = { id: string; label: string };
type CollectionRow = {
  id: string;
  name: string;
  published: boolean;
  productIds: string[];
};
type DiscountRow = {
  id: string;
  name: string;
  code: string;
  kind: "PERCENT" | "FIXED_LKR";
  amount: number;
  collectionId: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
};

export function StorefrontPanels({
  products,
  collections,
  discounts,
  collectionOptions,
  shop,
}: {
  products: ProductOption[];
  collections: CollectionRow[];
  discounts: DiscountRow[];
  collectionOptions: { id: string; name: string }[];
  shop: { publicName: string; announcement: string; instagramHandle: string; whatsappPhone: string };
}) {
  return (
    <Tabs defaultValue="collections">
      <TabsList className="w-full justify-start">
        <TabsTrigger value="collections">Collections</TabsTrigger>
        <TabsTrigger value="discounts">Discounts</TabsTrigger>
        <TabsTrigger value="shop">Shop</TabsTrigger>
      </TabsList>
      <TabsContent value="collections" className="space-y-3">
        <CollectionForm products={products} />
        {collections.length === 0 ? <p className="text-sm text-zinc-500">No collections yet.</p> : null}
        {collections.map((collection) => (
          <CollectionForm key={collection.id} products={products} collection={collection} />
        ))}
      </TabsContent>
      <TabsContent value="discounts" className="space-y-3">
        <p className="text-sm text-zinc-500">
          A code applies on the storefront and on a shop sale. Revenue is the total after the discount.
        </p>
        <DiscountForm collectionOptions={collectionOptions} />
        {discounts.length === 0 ? <p className="text-sm text-zinc-500">No discounts yet.</p> : null}
        {discounts.map((discount) => (
          <DiscountForm key={discount.id} collectionOptions={collectionOptions} discount={discount} />
        ))}
      </TabsContent>
      <TabsContent value="shop">
        <ShopForm shop={shop} />
      </TabsContent>
    </Tabs>
  );
}

function CollectionForm({
  products,
  collection,
}: {
  products: ProductOption[];
  collection?: CollectionRow;
}) {
  const [state, action, pending] = useActionState(saveCollection, {});
  const [order, setOrder] = useState<string[]>(collection?.productIds ?? []);
  useEffect(() => {
    if (state.ok) toast.success("Collection saved");
  }, [state.ok]);

  function toggle(id: string) {
    setOrder((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function move(id: string, direction: -1 | 1) {
    setOrder((current) => {
      const index = current.indexOf(id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= current.length) return current;
      const copy = [...current];
      const [row] = copy.splice(index, 1);
      copy.splice(next, 0, row);
      return copy;
    });
  }

  return (
    <Card>
      <CardHeader className="py-3">
        <CardTitle className="flex items-center gap-2 text-base">
          {collection?.name ?? "New collection"}
          {collection ? (
            <Badge tone={collection.published ? "success" : "neutral"}>{collection.published ? "Published" : "Hidden"}</Badge>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3">
          {collection ? <input type="hidden" name="id" value={collection.id} /> : null}
          <ActionStateBanner error={state.error} />
          <div>
            <Label>Name</Label>
            <Input name="name" required maxLength={80} defaultValue={collection?.name ?? ""} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="published" defaultChecked={collection?.published ?? false} />
            Published
          </label>
          <div className="space-y-1">
            {order.map((id) => (
              <input key={id} type="hidden" name="productId" value={id} />
            ))}
            {products.map((product) => {
              const checked = order.includes(product.id);
              return (
                <div key={product.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={checked} onChange={() => toggle(product.id)} aria-label={product.label} />
                  <span className="min-w-0 flex-1 truncate">{product.label}</span>
                  {checked ? (
                    <span className="flex gap-1">
                      <Button type="button" size="sm" variant="outline" onClick={() => move(product.id, -1)}>
                        Up
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => move(product.id, 1)}>
                        Down
                      </Button>
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Save collection"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function DiscountForm({
  discount,
  collectionOptions,
}: {
  discount?: DiscountRow;
  collectionOptions: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(saveDiscount, {});
  useEffect(() => {
    if (state.ok) toast.success("Discount saved");
  }, [state.ok]);
  return (
    <Card>
      <CardContent className="pt-4">
        <form action={action} className="grid gap-3 sm:grid-cols-2">
          {discount ? <input type="hidden" name="id" value={discount.id} /> : null}
          <div className="sm:col-span-2">
            <ActionStateBanner error={state.error} />
          </div>
          <div>
            <Label>Name</Label>
            <Input name="name" required maxLength={80} defaultValue={discount?.name ?? ""} />
          </div>
          <div>
            <Label>Code</Label>
            <Input name="code" maxLength={40} defaultValue={discount?.code ?? ""} placeholder="Blank for storefront only" />
          </div>
          <div>
            <Label>Kind</Label>
            <Select name="kind" defaultValue={discount?.kind ?? "PERCENT"}>
              <option value="PERCENT">Percent</option>
              <option value="FIXED_LKR">Fixed amount</option>
            </Select>
          </div>
          <div>
            <Label>Amount</Label>
            <Input name="amount" type="number" min={1} step={1} required defaultValue={discount?.amount ?? 10} />
          </div>
          <div>
            <Label>Collection</Label>
            <Select name="collectionId" defaultValue={discount?.collectionId ?? ""}>
              <option value="">Whole shop</option>
              {collectionOptions.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Starts</Label>
              <Input name="startsAt" type="date" defaultValue={discount?.startsAt ?? ""} />
            </div>
            <div>
              <Label>Ends</Label>
              <Input name="endsAt" type="date" defaultValue={discount?.endsAt ?? ""} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="active" defaultChecked={discount?.active ?? true} />
            Active
          </label>
          <div>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save discount"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ShopForm({ shop }: { shop: { publicName: string; announcement: string; instagramHandle: string; whatsappPhone: string } }) {
  const [state, action, pending] = useActionState(saveStorefront, {});
  useEffect(() => {
    if (state.ok) toast.success("Shop info saved");
  }, [state.ok]);
  return (
    <Card>
      <CardContent className="pt-4">
        <form action={action} className="grid max-w-xl gap-3">
          <ActionStateBanner error={state.error} />
          <div>
            <Label>Public name</Label>
            <Input name="publicName" required maxLength={80} defaultValue={shop.publicName} />
          </div>
          <div>
            <Label>Announcement</Label>
            <Input name="announcement" maxLength={240} defaultValue={shop.announcement} />
          </div>
          <div>
            <Label>Instagram</Label>
            <Input name="instagramHandle" maxLength={40} defaultValue={shop.instagramHandle} />
          </div>
          <div>
            <Label>WhatsApp</Label>
            <Input name="whatsappPhone" maxLength={30} defaultValue={shop.whatsappPhone} />
          </div>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Save shop"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
