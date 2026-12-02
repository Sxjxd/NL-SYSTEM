"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { toast } from "sonner";
import { setFulfillmentStatus } from "./actions";

const stages = [
  ["AWAITING_SHIPMENT", "Awaiting shipment"],
  ["PREPARING", "Preparing"],
  ["DISPATCHED", "Dispatched"],
  ["DELIVERED", "Delivered"],
] as const;

export function FulfillmentForm({
  invoiceNo,
  status,
}: {
  invoiceNo: string;
  status: string;
}) {
  const [state, action, pending] = useActionState(setFulfillmentStatus, {});

  useEffect(() => {
    if (state.ok) toast.success("Delivery stage saved");
  }, [state.ok]);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="invoiceNo" value={invoiceNo} />
      <Select name="fulfillmentStatus" defaultValue={status} className="h-9 min-w-44">
        {stages.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </Button>
      {state.error ? <span className="text-xs text-red-600">{state.error}</span> : null}
    </form>
  );
}
