import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ApplicantStatus } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getStatusConfig(status: ApplicantStatus): {
  label: string;
  className: string;
  dot: string;
} {
  const configs: Record<ApplicantStatus, { label: string; className: string; dot: string }> = {
    selected: {
      label: "Selected",
      className: "bg-primary text-primary-foreground",
      dot: "bg-primary",
    },
    rejected: {
      label: "Rejected",
      className: "bg-brick-soft text-destructive",
      dot: "bg-destructive",
    },
    pending: {
      label: "Pending",
      className: "bg-marigold text-foreground",
      dot: "bg-marigold",
    },
    reviewed: {
      label: "Reviewed",
      className: "bg-sky-soft text-foreground",
      dot: "bg-sky",
    },
  };
  return configs[status] ?? {
    label: String(status),
    className: "bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  };
}

export function getInitials(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

export function getScoreColor(score: number): string {
  void score;
  return "text-primary";
}

export function getScoreBarColor(score: number): string {
  void score;
  return "bg-primary";
}

export function formatDate(dateString: string): string {
  // Date-only values ("2011-04-02") parse as UTC midnight, so format them in
  // UTC too; otherwise they show a day early west of Greenwich.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateString);
  return new Date(dateString).toLocaleDateString("en-US", {
    timeZone: dateOnly ? "UTC" : undefined,
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function getRankMedal(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

/**
 * Whether a click landed on something that already handles clicks itself.
 *
 * The three record lists make a whole row clickable, which means the row has
 * to let anything interactive inside it speak for itself. Asked of the element
 * and its ancestors rather than of a list of tag names: a Radix menu item is a
 * `<div role="menuitem">`, and a guard that read only for `<a>` and `<button>`
 * let "Delete" in the row menu also open the row's detail sheet -- which then
 * held the focus trap and covered the delete confirmation.
 *
 * `[data-row-ignore]` is the opt-in for anything this cannot recognise.
 */
export function isInteractive(target: HTMLElement | null): boolean {
  return Boolean(
    target?.closest(
      'a,button,input,select,textarea,label,[role="menuitem"],[role="menuitemcheckbox"],' +
        '[role="menuitemradio"],[role="option"],[role="dialog"],[role="menu"],[data-row-ignore]'
    )
  );
}
