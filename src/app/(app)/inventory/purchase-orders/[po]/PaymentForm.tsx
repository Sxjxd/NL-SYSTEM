"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { ConfirmActionForm } from "@/components/ui/confirm-action";
import { formatLkr } from "@/lib/format";
import { supplierPaymentLabels, type SupplierPaymentMethod } from "@/lib/purchase-orders";
import { addSupplierPayment, voidSupplierPayment } from "../actions";

export function PaymentForm({
  poNumber,
  balance,
  payments,
}: {
  poNumber: string;
  balance: number;
  payments: {
    id: string;
    date: string;
    method: SupplierPaymentMethod;
    amount: number;
    reference: string;
    voided: boolean;
  }[];
}) {
  const [state, action, pending] = useActionState(addSupplierPayment, {});
  useEffect(() => {
    if (state.ok) toast.success("Supplier payment recorded");
  }, [state.ok]);

  return (
    <div className="space-y-3">
      <form action={action} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="poNumber" value={poNumber} />
        <ActionStateBanner error={state.error} />
        <div>
          <Label>Date</Label>
          <Input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </div>
        <div>
          <Label>Method</Label>
          <Select name="method" defaultValue="BANK">
            {Object.entries(supplierPaymentLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Amount (LKR)</Label>
          <Input name="amount" type="number" min={1} max={Math.max(1, balance)} required />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={pending || balance <= 0} className="w-full">
            {balance <= 0 ? "Paid" : pending ? "Saving..." : "Add payment"}
          </Button>
        </div>
      </form>
      <ul className="space-y-2">
        {payments.map((payment) => (
          <li key={payment.id} className="flex items-center justify-between gap-2 text-sm">
            <span className={payment.voided ? "text-zinc-400 line-through" : "text-zinc-700"}>
              {payment.date} · {supplierPaymentLabels[payment.method]} · {formatLkr(payment.amount)}
              {payment.reference ? ` · ${payment.reference}` : ""}
            </span>
            {payment.voided ? (
              <span className="text-xs text-zinc-400">Removed</span>
            ) : (
              <ConfirmActionForm
                action={voidSupplierPayment}
                fields={{ poNumber, paymentId: payment.id }}
                title="Remove this supplier payment?"
                description="The row stays on the order so the deposit history is not erased."
                confirmLabel="Remove payment"
                successMessage="Payment removed"
                trigger={
                  <Button type="button" variant="ghost" size="xs">
                    Remove
                  </Button>
                }
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
