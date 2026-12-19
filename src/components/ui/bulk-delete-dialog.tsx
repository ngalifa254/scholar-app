"use client";

import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface BulkDeleteDialogProps {
  open: boolean;
  /** The exact number of records that will go. */
  count: number;
  /** Singular noun for the records: "applicant", "scholar". */
  noun: string;
  busy: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

/** Confirmation for a bulk delete. Names the exact count and says it is final. */
export function BulkDeleteDialog({
  open,
  count,
  noun,
  busy,
  error,
  onOpenChange,
  onConfirm,
}: BulkDeleteDialogProps) {
  const plural = count === 1 ? noun : `${noun}s`;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle aria-hidden="true" className="h-5 w-5" />
            Delete {count} {plural}?
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          This permanently deletes {count} {plural} and every file stored for{" "}
          {count === 1 ? "it" : "them"} — photos, thumbnails and documents. Files still used by
          another record are kept. <span className="font-medium text-foreground">This cannot be undone.</span>
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm} className="gap-1.5">
            {busy ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            )}
            {busy ? "Deleting…" : `Delete ${count} ${plural}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
