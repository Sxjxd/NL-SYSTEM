"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setPurchaseOrderStatus } from "../actions";

export function OrderActions({
  poNumber,
  status,
  expectedArrival,
  canCancel,
}: {
  poNumber: string;
  status: string;
  expectedArrival: string;
  canCancel: boolean;
}) {
  const [state, action, pending] = useActionState(setPurchaseOrderStatus, {});
  useEffect(() => {
    if (state.ok) toast.success("Order updated");
    if (state.error) toast.error(state.error);
  }, [state.ok, state.error]);

  return (
    <div className="flex flex-wrap gap-2">
      {status === "DRAFT" ? (
        <form action={action}>
          <input type="hidden" name="poNumber" value={poNumber} />
          <input type="hidden" name="status" value="ORDERED" />
          {expectedArrival ? <input type="hidden" name="expectedArrival" value={expectedArrival} /> : null}
          <Button type="submit" size="sm" disabled={pending}>
            Place order
          </Button>
        </form>
      ) : null}
      {canCancel ? (
        <form action={action}>
          <input type="hidden" name="poNumber" value={poNumber} />
          <input type="hidden" name="status" value="CANCELLED" />
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            Cancel order
          </Button>
        </form>
      ) : null}
    </div>
  );
}
