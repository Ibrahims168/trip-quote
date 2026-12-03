"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { deleteAgencyAccount, updateProfile } from "./actions";

export function ProfileForm({ fullName, email }: { fullName: string; email: string }) {
  const [name, setName] = useState(fullName);
  const [pending, start] = useTransition();
  return (
    <div>
      <p className="mb-2 text-[13px] font-medium text-foreground/80">Your profile</p>
      <div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await updateProfile(name);
              if (r.ok) toast.success("Profile updated");
              else toast.error(r.error);
            });
          }}
        >
          <Field label="Full name" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button type="submit" variant="outline" loading={pending}>Save</Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">{email}</p>
        <a href="/forgot-password" className="mt-3 inline-block text-sm text-primary hover:underline">Change password</a>
      </div>
    </div>
  );
}

export function DangerZone({ agencyName }: { agencyName: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="rounded-lg border border-rose-200 p-4 dark:border-rose-900">
      <p className="text-sm font-medium text-danger">Delete agency account</p>
      <p className="text-sm text-muted-foreground">Permanently deletes your agency, customers, quotations, files and your login. Active subscriptions are cancelled. This cannot be undone.</p>
      {!open ? (
        <Button variant="outline" size="sm" className="mt-3 text-danger" onClick={() => setOpen(true)}>Delete account…</Button>
      ) : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label={`Type "${agencyName}" to confirm`} className="flex-1"><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <Button
            variant="danger"
            loading={pending}
            disabled={confirm !== agencyName}
            onClick={() =>
              start(async () => {
                const r = await deleteAgencyAccount(confirm);
                if (r && !r.ok) toast.error(r.error);
              })
            }
          >
            Delete permanently
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      )}
    </div>
  );
}
