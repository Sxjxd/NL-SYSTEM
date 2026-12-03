"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmActionForm } from "@/components/ui/confirm-action";
import { ActionStateBanner } from "@/components/ui/form-patterns";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { assignableRoles, shopRoleLabels } from "@/lib/permissions";
import { addTeamMember, setTeamRole } from "./actions";

const editableRoles = assignableRoles;

export function EditMemberForm({
  membershipId,
  name,
  role,
  active,
}: {
  membershipId: string;
  name: string;
  role: string;
  active: boolean;
}) {
  const [state, formAction, pending] = useActionState(setTeamRole, {});
  const [nextRole, setNextRole] = useState(
    editableRoles.includes(role as (typeof editableRoles)[number]) ? role : "SALES_MANAGER",
  );
  const [nextActive, setNextActive] = useState(active ? "yes" : "no");
  useEffect(() => {
    if (state.ok) toast.success("Access updated");
  }, [state.ok]);

  return (
    <form action={formAction} className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
      <input type="hidden" name="membershipId" value={membershipId} />
      <Select name="role" value={nextRole} onChange={(event) => setNextRole(event.target.value)} aria-label="Role" className="sm:w-auto">
        {editableRoles.map((item) => (
          <option key={item} value={item}>
            {shopRoleLabels[item]}
          </option>
        ))}
      </Select>
      <Select
        name="active"
        value={nextActive}
        onChange={(event) => setNextActive(event.target.value)}
        aria-label="Access"
        className="sm:w-auto"
      >
        <option value="yes">Can sign in</option>
        <option value="no">Deactivated</option>
      </Select>
      {active && nextActive === "no" ? (
        <ConfirmActionForm
          action={setTeamRole}
          fields={{ membershipId, role: nextRole, active: "no" }}
          title={`Deactivate ${name}?`}
          description="They will be signed out. Their sales stay on the books."
          confirmLabel="Deactivate"
          successMessage="Access updated"
          trigger={
            <Button type="button" size="sm" variant="outline">
              Save
            </Button>
          }
        />
      ) : (
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Save
        </Button>
      )}
      <div className="basis-full">
        <ActionStateBanner error={state.error} />
      </div>
    </form>
  );
}

export function AddPersonForm() {
  const [state, formAction, pending] = useActionState(addTeamMember, {});
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    if (state.ok) toast.success("Person added");
  }, [state.ok]);

  if (state.ok && state.password) {
    return (
      <div className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-4">
        <p className="text-sm font-medium">
          Give {state.name} this password. It will not be shown again.
        </p>
        <Input readOnly value={state.password} aria-label="Temporary password" />
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
      <div className="text-sm font-semibold sm:col-span-2">Add a person</div>
      <ActionStateBanner error={state.error} />
      <div>
        <Label htmlFor="team-name">Name</Label>
        <Input id="team-name" name="name" required maxLength={80} />
      </div>
      <div>
        <Label htmlFor="team-email">Email</Label>
        <Input id="team-email" name="email" type="email" required />
      </div>
      <div>
        <Label htmlFor="team-role">Role</Label>
        <Select id="team-role" name="role" defaultValue="SALES_MANAGER">
          {editableRoles.map((role) => (
            <option key={role} value={role}>
              {shopRoleLabels[role]}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="team-password">Temporary password</Label>
        <div className="flex gap-2">
          <Input
            id="team-password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
          />
          <Button
            type="button"
            variant="outline"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((value) => !value)}
          >
            Show
          </Button>
        </div>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Add person"}
        </Button>
      </div>
    </form>
  );
}
