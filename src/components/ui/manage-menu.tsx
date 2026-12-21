"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * The one record-level action control shared by the three detail pages: a
 * primary "Manage" button opening a Radix menu, which brings the keyboard and
 * screen-reader behaviour with it (arrow keys, type-ahead, Escape, focus
 * return).
 *
 * `modal={false}` is deliberate. Several items open a confirmation dialog, and
 * a modal menu locks pointer events on the body while it closes; when the
 * dialog mounts in that same tick the lock can outlive the menu and leave the
 * page unclickable. The dialog does its own focus trapping either way.
 */
export function ManageMenu({
  label,
  children,
}: {
  /** What the button is called to a screen reader, e.g. "Manage scholar". */
  label: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" aria-label={label} className="gap-1.5">
          Manage
          <ChevronDown className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
