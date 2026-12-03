"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { paymentMethodOptions } from "@/lib/payment-methods";
import { toast } from "sonner";
import { createExpense } from "./actions";

export function ExpenseForm() {
  const [state, formAction, pending] = useActionState(createExpense, {});

  useEffect(() => {
    if (state.ok) toast.success("Expense added");
  }, [state.ok]);

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div className="sm:col-span-2 lg:col-span-3">
        <ActionStateBanner error={state.error} />
      </div>

      <div>
        <Label>Date</Label>
        <Input
          name="date"
          type="date"
          defaultValue={new Date().toISOString().slice(0, 10)}
          required
        />
      </div>
      <div>
        <Label>Category</Label>
        <Input name="category" placeholder="Marketing" required />
      </div>
      <div className="sm:col-span-2 lg:col-span-1">
        <Label>Description</Label>
        <Input name="description" placeholder="Instagram – Post Boost" required />
      </div>
      <div>
        <Label>Amount (LKR)</Label>
        <Input name="amount" type="number" min={1} step={1} required />
      </div>
      <div>
        <Label>Payment</Label>
        <Select name="paymentMethod" defaultValue="BANK">
          {paymentMethodOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label>Notes</Label>
        <Input name="notes" placeholder="Nov 2025 campaign" />
      </div>
      <div className="self-end">
        <Button className="w-full" disabled={pending}>
          {pending ? "Adding..." : "Add"}
        </Button>
      </div>
    </form>
  );
}
