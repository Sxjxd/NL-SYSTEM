"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { createPurchaseOrder } from "../actions";

type VariantOption = { id: string; label: string; waiting: number };
type Line = { variantId: string; qty: number; unitCost: number };

export function NewPurchaseOrderForm({
  suppliers,
  variants,
  initialLines,
}: {
  suppliers: { id: string; name: string }[];
  variants: VariantOption[];
  initialLines: Line[];
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(
    initialLines.length > 0 ? initialLines : [{ variantId: variants[0]?.id ?? "", qty: 1, unitCost: 0 }],
  );
  const [state, action, pending] = useActionState(createPurchaseOrder, {});

  useEffect(() => {
    if (state.ok && state.poNumber) {
      toast.success("Purchase order saved");
      router.push(`/inventory/purchase-orders/${encodeURIComponent(state.poNumber)}`);
    }
  }, [router, state.ok, state.poNumber]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <ActionStateBanner error={state.error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Supplier</Label>
          <Select name="supplierId" required defaultValue={suppliers[0]?.id ?? ""}>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Expected arrival</Label>
          <Input name="expectedArrival" type="date" />
        </div>
        <div>
          <Label>Shipping / landed cost (LKR)</Label>
          <Input name="shippingCost" type="number" min={0} step={1} defaultValue={0} />
        </div>
        <div>
          <Label>Notes</Label>
          <Input name="notes" placeholder="Supplier invoice, colourway, courier" />
        </div>
      </div>

      <div className="space-y-2">
        {lines.map((line, index) => (
          <div key={index} className="grid gap-2 rounded-xl border border-zinc-200 bg-white p-3 sm:grid-cols-[minmax(15rem,1fr)_90px_120px_auto]">
            <Select
              value={line.variantId}
              onChange={(event) =>
                setLines((current) =>
                  current.map((row, rowIndex) =>
                    rowIndex === index ? { ...row, variantId: event.target.value } : row,
                  ),
                )
              }
            >
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.label}
                  {variant.waiting > 0 ? ` · ${variant.waiting} waiting` : ""}
                </option>
              ))}
            </Select>
            <Input
              type="number"
              min={1}
              value={line.qty}
              aria-label="Quantity"
              onChange={(event) =>
                setLines((current) =>
                  current.map((row, rowIndex) =>
                    rowIndex === index ? { ...row, qty: Number(event.target.value) } : row,
                  ),
                )
              }
            />
            <Input
              type="number"
              min={0}
              value={line.unitCost}
              aria-label="Unit cost LKR"
              onChange={(event) =>
                setLines((current) =>
                  current.map((row, rowIndex) =>
                    rowIndex === index ? { ...row, unitCost: Number(event.target.value) } : row,
                  ),
                )
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLines((current) => current.filter((_, rowIndex) => rowIndex !== index))}
            >
              Remove
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setLines((current) => [...current, { variantId: variants[0]?.id ?? "", qty: 1, unitCost: 0 }])
          }
        >
          Add product
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="draft" variant="outline" disabled={pending}>
          Save draft
        </Button>
        <Button type="submit" name="intent" value="order" disabled={pending}>
          {pending ? "Saving..." : "Place order"}
        </Button>
      </div>
    </form>
  );
}
