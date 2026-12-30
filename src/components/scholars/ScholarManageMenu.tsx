"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Loader2, Pencil, RotateCcw, UserRoundX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ManageMenu } from "@/components/ui/manage-menu";
import { updateScholarProgramStatus } from "@/lib/actions";
import type { Scholar, ScholarStatus } from "@/types";

interface Props {
  scholar: Scholar;
  /** Archiving deletes the scholar record; `updateScholarProgramStatus` re-checks. */
  canArchive?: boolean;
  /**
   * `scholars.edit`. Every status change is an edit to the record, and the
   * action now requires it as the floor, with `scholars.archive` on top for
   * the one that deletes. Passed down rather than asked here, because the
   * detail page already asks it for its own controls.
   */
  canEdit?: boolean;
}

export default function ScholarManageMenu({
  scholar,
  canArchive = false,
  canEdit = false,
}: Props) {
  const router = useRouter();
  const [pendingStatus, setPendingStatus] = useState<ScholarStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const action = pendingStatus === "archived"
    ? { title: "Archive scholar", label: "Archive", icon: Archive }
    : pendingStatus === "withdrawn"
      ? { title: "Remove from program", label: "Remove from program", icon: UserRoundX }
      : { title: "Restore scholar", label: "Restore to active", icon: RotateCcw };

  async function confirmAction() {
    if (!pendingStatus) return;
    setSaving(true);
    setError(null);
    const result = await updateScholarProgramStatus(scholar.id, pendingStatus);
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setPendingStatus(null);
    if (result.beneficiaryId) router.replace(`/past-beneficiaries/${result.beneficiaryId}`);
    else router.refresh();
  }

  const isRemoved = scholar.status === "withdrawn";
  const isArchived = scholar.status === "archived";

  return (
    <>
      <ManageMenu label="Manage scholar">
        {canEdit && (
          <DropdownMenuItem asChild>
            <Link href={`/scholars/${scholar.id}/edit`}>
              <Pencil className="h-4 w-4" /> Edit
            </Link>
          </DropdownMenuItem>
        )}
        {/* A scholar already out of the programme can only come back to it. */}
        {isRemoved || isArchived ? (
          canEdit && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setPendingStatus("active")}>
                <RotateCcw className="h-4 w-4" /> Restore to active
              </DropdownMenuItem>
            </>
          )
        ) : (
          <>
            {canArchive && (
              <DropdownMenuItem onSelect={() => setPendingStatus("archived")}>
                <Archive className="h-4 w-4" /> Archive
              </DropdownMenuItem>
            )}
            {canEdit && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => setPendingStatus("withdrawn")}
                  className="text-destructive focus:text-destructive"
                >
                  <UserRoundX className="h-4 w-4" /> Remove from program
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </ManageMenu>

      <Dialog open={!!pendingStatus} onOpenChange={(open) => { if (!open && !saving) { setPendingStatus(null); setError(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{action.title}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {pendingStatus === "archived"
              ? `${scholar.firstName} ${scholar.lastName} will move to Past beneficiaries with their documents and activity history.`
              : pendingStatus === "withdrawn"
                ? `${scholar.firstName} ${scholar.lastName} will be marked as removed from the program. Their record and documents will be kept.`
                : `${scholar.firstName} ${scholar.lastName} will return to the active Scholars list.`}
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setPendingStatus(null)}>Cancel</Button>
            <Button type="button" variant={pendingStatus === "withdrawn" ? "destructive" : "default"} disabled={saving} onClick={confirmAction} className="gap-1.5">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <action.icon className="h-4 w-4" />}
              {saving ? "Saving…" : action.label}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
