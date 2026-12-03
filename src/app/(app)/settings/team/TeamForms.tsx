"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { shopRoleLabels } from "@/lib/permissions";
import { addTeamMember, setTeamRole } from "./actions";

const editableRoles = ["SALES_MANAGER", "MARKETING", "IT_EXECUTIVE"] as const;

export function TeamForms(
  props:
    | { mode: "add" }
    | { mode: "edit"; membershipId: string; role: string; active: boolean },
) {
  const action = props.mode === "add" ? addTeamMember : setTeamRole;
  const [state, formAction, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.ok) toast.success(props.mode === "add" ? "Person added" : "Access updated");
    if (state.error) toast.error(state.error);
  }, [props.mode, state.error, state.ok]);

  if (props.mode === "edit") {
    return (
      <form action={formAction} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="membershipId" value={props.membershipId} />
        <Select name="role" defaultValue={editableRoles.includes(props.role as (typeof editableRoles)[number]) ? props.role : "SALES_MANAGER"} aria-label="Role">
          {editableRoles.map((role) => (
            <option key={role} value={role}>
              {shopRoleLabels[role]}
            </option>
          ))}
        </Select>
        <Select name="active" defaultValue={props.active ? "yes" : "no"} aria-label="Access">
          <option value="yes">Can sign in</option>
          <option value="no">Deactivated</option>
        </Select>
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Save
        </Button>
      </form>
    );
  }

  return (
    <form action={formAction} className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
      <div className="sm:col-span-2 text-sm font-semibold">Add a person</div>
      <div>
        <Label>Name</Label>
        <Input name="name" required maxLength={80} />
      </div>
      <div>
        <Label>Email</Label>
        <Input name="email" type="email" required />
      </div>
      <div>
        <Label>Role</Label>
        <Select name="role" defaultValue="SALES_MANAGER">
          {editableRoles.map((role) => (
            <option key={role} value={role}>
              {shopRoleLabels[role]}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label>Temporary password</Label>
        <Input name="password" type="text" required minLength={8} autoComplete="off" />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Add person"}
        </Button>
      </div>
    </form>
  );
}
