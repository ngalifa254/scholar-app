// Same rules as the website's functions/src/adminUserAccess.ts and adminTeam.ts.
// Both apps share the Firestore `admins` collection, so keep the two in step.
//
// Only `isStaffRole` is called here now: Student Center stopped writing to
// `admins` when /team became a signpost to the dashboard's Team & roles
// screen. `toTeamMember` and `removalBlocker` stay because this file is a
// mirror of the website's rules and team-rules.test.ts holds it to them -- the
// shape is the contract, not whether this app happens to use every part of it.

export type StaffRole = "staff" | "superadmin";

export interface TeamMember {
  id: string;
  displayName: string;
  email: string;
  role: StaffRole;
}

export function isStaffRole(value: unknown): value is StaffRole {
  return value === "staff" || value === "superadmin";
}

/** Records made by hand in the Firebase console may lack an email, hence the fallback. */
export function toTeamMember(
  id: string,
  data: Record<string, unknown> | undefined,
  fallbackEmail = ""
): TeamMember | null {
  if (!data || !isStaffRole(data.role)) return null;
  const email = typeof data.email === "string" ? data.email.trim() || fallbackEmail : fallbackEmail;
  if (!email) return null;
  const name = typeof data.displayName === "string" ? data.displayName.trim() : "";
  return { id, displayName: name || email, email, role: data.role };
}

export function removalBlocker(check: {
  callerUid: string;
  callerRole: StaffRole;
  targetUid: string;
  targetRole: unknown;
  superadminCount: number;
}): string | null {
  if (check.callerUid === check.targetUid) return "You cannot remove your own account.";
  if (check.targetRole === "superadmin") {
    if (check.callerRole !== "superadmin") return "Only a superadmin can remove another superadmin.";
    if (check.superadminCount <= 1) return "The last superadmin cannot be removed.";
  }
  return null;
}
