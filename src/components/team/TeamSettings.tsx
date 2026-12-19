"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { sendPasswordResetEmail } from "firebase/auth";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getFirebaseAuth } from "@/lib/firebase-client";
import type { TeamOverview } from "@/lib/team";
import { addTeamMember, removeTeamMember } from "@/lib/team-actions";
import type { StaffRole, TeamMember } from "@/lib/team-rules";

const ROLE_LABEL: Record<StaffRole, string> = { staff: "Staff", superadmin: "Superadmin" };

export default function TeamSettings({ team }: { team: TeamOverview }) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [role, setRole] = useState<StaffRole>("staff");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unsentEmail, setUnsentEmail] = useState("");
  const [removeTarget, setRemoveTarget] = useState<TeamMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  if (!team.canManage) {
    return (
      <Card>
        <CardHeader><CardTitle>Team</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            You can use the Student Center, but your account is not on the team list yet. Ask a superadmin to add you before you manage other people.
          </p>
        </CardContent>
      </Card>
    );
  }

  async function sendPasswordEmail(email: string) {
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email);
      setUnsentEmail("");
      return true;
    } catch {
      setUnsentEmail(email);
      return false;
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await addTeamMember({
        displayName: String(data.get("displayName") ?? ""),
        email: String(data.get("email") ?? ""),
        role,
      });
      if (!result.member) {
        setError(result.error ?? "Could not add this person. Please try again.");
        return;
      }
      const { displayName, email } = result.member;
      if (!result.needsPasswordEmail) {
        setNotice(`${displayName} was added. They can sign in with their existing password.`);
      } else if (await sendPasswordEmail(email)) {
        setNotice(`${displayName} was added. An email to set a password was sent to ${email}.`);
      } else {
        setNotice(`${displayName} was added.`);
      }
      setFormOpen(false);
      setRole("staff");
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleResend() {
    const email = unsentEmail;
    setSaving(true);
    if (await sendPasswordEmail(email)) setNotice(`An email to set a password was sent to ${email}.`);
    setSaving(false);
  }

  async function handleRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError("");
    try {
      const result = await removeTeamMember(removeTarget.id);
      if (result.error) {
        setRemoveError(result.error);
        return;
      }
      setNotice(`${removeTarget.displayName} was removed and can no longer sign in.`);
      setRemoveTarget(null);
      router.refresh();
    } catch {
      setRemoveError("Could not reach the server. Check your connection and try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-end justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Team</CardTitle>
          <p className="max-w-md text-sm text-muted-foreground">
            This list is shared with the website dashboard. Everyone here can open student records and website donations.
          </p>
        </div>
        {!formOpen && (
          <Button type="button" onClick={() => { setError(""); setNotice(""); setFormOpen(true); }}>
            <UserPlus className="h-4 w-4" /> Add user
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {notice && <p role="status" className="rounded-md bg-leaf-soft px-4 py-2.5 text-sm">{notice}</p>}
        {unsentEmail && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-brick-soft px-4 py-2.5 text-sm text-destructive">
            <span>The password email to {unsentEmail} could not be sent.</span>
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={handleResend}>Send it again</Button>
          </div>
        )}

        {formOpen && (
          <form onSubmit={handleAdd} className="space-y-4 rounded-lg bg-muted p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="team-name">Name</Label>
                <Input id="team-name" name="displayName" maxLength={120} autoComplete="off" autoFocus required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="team-email">Email</Label>
                <Input id="team-email" name="email" type="email" maxLength={254} autoComplete="off" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="team-role">Role</Label>
                <Select value={role} onValueChange={(value) => setRole(value as StaffRole)}>
                  <SelectTrigger id="team-role"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Staff</SelectItem>
                    {team.role === "superadmin" && <SelectItem value="superadmin">Superadmin</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Staff can do everything except add or remove superadmins. New users get an email to set their own password.
            </p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Adding…" : "Add user"}
              </Button>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</Button>
            </div>
          </form>
        )}

        {team.error ? (
          <p role="alert" className="text-sm text-destructive">{team.error}</p>
        ) : (
          <ul className="divide-y divide-border">
            {team.members.map((member) => {
              const isSelf = member.id === team.currentUid;
              const canRemove = !isSelf && (member.role !== "superadmin" || team.role === "superadmin");
              return (
                <li key={member.id} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-semibold">
                      {member.displayName}
                      {isSelf && <span className="font-normal text-muted-foreground"> (you)</span>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{member.email}</p>
                  </div>
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${member.role === "superadmin" ? "bg-primary text-primary-foreground" : "bg-leaf-soft text-primary"}`}>
                    {ROLE_LABEL[member.role]}
                  </span>
                  {canRemove && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Remove ${member.displayName}`}
                      onClick={() => { setRemoveError(""); setNotice(""); setRemoveTarget(member); }}
                    >
                      Remove
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {team.allowlistOnly.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Also able to sign in here through the server settings: {team.allowlistOnly.join(", ")}. Add them above to manage them from this page.
          </p>
        )}
      </CardContent>

      <Dialog open={!!removeTarget} onOpenChange={(open) => { if (!open && !removing) setRemoveTarget(null); }}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Remove {removeTarget?.displayName}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            They lose access to both the Student Center and the website dashboard straight away, and their sign-in account is deleted. Records they worked on are kept.
          </p>
          {removeError && <p role="alert" className="text-sm text-destructive">{removeError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={removing} onClick={() => setRemoveTarget(null)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={removing} onClick={handleRemove}>
              {removing ? "Removing…" : "Remove user"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
