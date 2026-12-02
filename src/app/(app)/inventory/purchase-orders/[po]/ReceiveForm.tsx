"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { receivePurchaseOrder } from "../actions";

export function ReceiveForm({
  poNumber,
  lines,
}: {
  poNumber: string;
  lines: { id: string; label: string; remaining: number }[];
}) {
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(lines.map((line) => [line.id, line.remaining])),
  );
  const [state, action, pending] = useActionState(receivePurchaseOrder, {});

  useEffect(() => {
    if (state.ok) toast.success("Goods received. Waiting pre-orders were filled first.");
  }, [state.ok]);

  const payload = lines.map((line) => ({ lineId: line.id, qty: qty[line.id] ?? 0 }));

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="poNumber" value={poNumber} />
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <ActionStateBanner error={state.error} />
      {lines.map((line) => (
        <div key={line.id} className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{line.label}</div>
            <div className="text-xs text-zinc-500">{line.remaining} still to arrive</div>
          </div>
          <div className="w-24">
            <Label className="sr-only">Arrived</Label>
            <Input
              type="number"
              min={0}
              max={line.remaining}
              value={qty[line.id] ?? 0}
              onChange={(event) =>
                setQty((current) => ({ ...current, [line.id]: Number(event.target.value) }))
              }
            />
          </div>
        </div>
      ))}
      <Button type="submit" disabled={pending}>
        {pending ? "Receiving..." : "Receive into stock"}
      </Button>
    </form>
  );
}
