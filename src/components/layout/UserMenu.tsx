"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut, Users } from "lucide-react";
import { signOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase-client";
import { useCan } from "@/components/auth/permissions";
import { withBasePath } from "@/lib/base-path";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface SignedInUser {
  email: string;
  displayName: string;
  role: "staff" | "superadmin";
}

const ROLE_LABEL: Record<SignedInUser["role"], string> = {
  staff: "Staff",
  superadmin: "Superadmin",
};

/** Two letters from a display name, or the first two of the email's local part. */
function initialsFor(user: SignedInUser) {
  const name = user.displayName.trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  const local = user.email.split("@")[0] ?? "";
  return (local.slice(0, 2) || "?").toUpperCase();
}

export function UserMenu({ user }: { user: SignedInUser }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  // Was a prop computed in the root layout. Asked here instead, so the entry
  // and the page behind it name the same permission; /team checks it again.
  const canManageTeam = useCan("team.manage");
  const name = user.displayName.trim() || user.email;

  /**
   * Ends both halves of being signed in: the `__session` cookie this app runs
   * on, and the Firebase Auth session in the browser.
   *
   * The Firebase session is shared with the website's admin dashboard, because
   * both apps are served from wahomefoundation.com, so signing out here signs
   * the person out of the dashboard as well. That is the intended behaviour —
   * leaving it behind would mean "Sign out" visibly signed you out while the
   * automatic hand-off on /login silently signed you straight back in.
   *
   * The cookie goes first. If Firebase sign-out fails the session is already
   * gone, which is the half that guards this app's data; the reverse order
   * could leave the cookie live with no way to reach this menu again.
   */
  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch(withBasePath("/api/auth/session"), { method: "DELETE" });
    } finally {
      try {
        await signOut(getFirebaseAuth());
      } catch {
        // Nothing to undo: the session cookie is already cleared, and the
        // Firebase session expires on its own.
      }
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${name}`}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span aria-hidden="true">{initialsFor(user)}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{ROLE_LABEL[user.role]}</p>
        </div>
        <DropdownMenuSeparator />
        {canManageTeam && (
          <DropdownMenuItem asChild>
            <Link href="/team" className="flex items-center gap-2">
              <Users aria-hidden="true" className="h-4 w-4" /> Team &amp; roles
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={handleSignOut}
          disabled={signingOut}
          className="flex items-center gap-2"
        >
          <LogOut aria-hidden="true" className="h-4 w-4" />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
        <p className="px-2 pb-1.5 pt-0.5 text-xs text-muted-foreground">
          Signs you out of the website admin too.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
