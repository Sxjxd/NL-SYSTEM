"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { updateDelivery } from "./delivery-actions";

export function DeliveryPanel({
  invoiceNo,
  courier,
  trackingNumber,
  dispatchedAt,
  deliveredAt,
}: {
  invoiceNo: string;
  courier: string;
  trackingNumber: string;
  dispatchedAt: string;
  deliveredAt: string;
}) {
  const [state, action, pending] = useActionState(updateDelivery, {});
  useEffect(() => {
    if (state.ok) toast.success("Delivery details saved");
  }, [state.ok]);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="invoiceNo" value={invoiceNo} />
      <ActionStateBanner error={state.error} />
      <div>
        <Label>Courier</Label>
        <Input name="courier" defaultValue={courier} placeholder="Pronto, Domex, PickMe" />
      </div>
      <div>
        <Label>Tracking number</Label>
        <Input name="trackingNumber" defaultValue={trackingNumber} placeholder="Waybill" />
      </div>
      <div>
        <Label>Dispatched</Label>
        <Input name="dispatchedAt" type="date" defaultValue={dispatchedAt} />
      </div>
      <div>
        <Label>Delivered</Label>
        <Input name="deliveredAt" type="date" defaultValue={deliveredAt} />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          {pending ? "Saving..." : "Save delivery"}
        </Button>
      </div>
    </form>
  );
}
