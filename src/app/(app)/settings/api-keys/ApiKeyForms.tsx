"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmActionForm } from "@/components/ui/confirm-action";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { Input, Label } from "@/components/ui/input";
import { createApiKey, revokeApiKey } from "./actions";

export function CreateKeyForm() {
  const [state, action, pending] = useActionState(createApiKey, {});
  useEffect(() => {
    if (state.ok && state.token) toast.success("API key created");
  }, [state.ok, state.token]);
  return (
    <Card>
      <CardHeader className="py-3">
        <CardTitle className="text-base">New key</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3">
          <ActionStateBanner error={state.error} />
          {state.token ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="font-medium">Copy this key now. It will not be shown again.</p>
              <p className="mt-1 break-all font-mono text-xs">{state.token}</p>
            </div>
          ) : null}
          <div>
            <Label>Name</Label>
            <Input name="name" required maxLength={80} placeholder="Shop assistant" />
          </div>
          <fieldset className="space-y-1 text-sm">
            <legend className="mb-1 text-xs font-medium text-zinc-500">Scopes</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="catalog:read" /> Catalog
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="stock:read" /> Stock
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="reports:read" /> Shop summary, including profit
            </label>
          </fieldset>
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Creating…" : "Create key"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function RevokeKeyButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmActionForm
      action={revokeApiKey}
      fields={{ id }}
      title={`Revoke ${name}?`}
      description="This key stops working immediately. The row stays so you can see that it was revoked."
      confirmLabel="Revoke"
      successMessage="Key revoked"
      trigger={
        <Button type="button" size="sm" variant="outline">
          Revoke
        </Button>
      }
    />
  );
}
