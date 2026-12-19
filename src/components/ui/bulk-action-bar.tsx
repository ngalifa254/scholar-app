"use client";

import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BulkActionBarProps {
  /** How many rows are ticked. The bar hides itself at zero. */
  count: number;
  /** What the rows are, for the count label: "applicant", "scholar". */
  noun: string;
  onClear: () => void;
  /** Disables the clear button while an action is in flight. */
  busy?: boolean;
  /** The action controls, right-aligned. */
  children: React.ReactNode;
}

/**
 * The bar that appears along the bottom of a list once rows are ticked. It
 * sticks to the bottom of the scrolling area so it stays reachable in a long
 * list, and announces the count politely as it changes.
 */
export function BulkActionBar({ count, noun, onClear, busy = false, children }: BulkActionBarProps) {
  if (count === 0) return null;

  return (
    <div
      role="region"
      aria-label={`Actions for selected ${noun}s`}
      className="sticky bottom-4 z-20 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border border-border bg-card px-4 py-3 shadow-lg"
    >
      <p aria-live="polite" className="text-sm font-medium">
        {count} {noun}
        {count === 1 ? "" : "s"} selected
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClear}
        disabled={busy}
        className="gap-1.5 text-muted-foreground"
      >
        <X aria-hidden="true" className="h-3.5 w-3.5" />
        Clear selection
      </Button>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}
