import "server-only";

import { getAuthEmails } from "./firebase-rest";
import { getStaffFirestore } from "./staff-firestore";
import { allowedStaffEmails, requireStaffSession } from "./staff-auth";
import { toTeamMember, type StaffRole, type TeamMember } from "./team-rules";

export interface TeamOverview {
  currentUid: string;
  role: StaffRole;
  canManage: boolean;
  members: TeamMember[];
  /** People who can sign in only because their email is in FIREBASE_STAFF_EMAILS. */
  allowlistOnly: string[];
  error?: string;
}

export async function getTeamOverview(): Promise<TeamOverview> {
  const session = await requireStaffSession();
  const overview: TeamOverview = {
    currentUid: session.uid,
    role: session.role,
    canManage: session.canManageTeam,
    members: [],
    allowlistOnly: [],
  };
  if (!session.canManageTeam) return overview;

  try {
    const db = await getStaffFirestore();
    const snapshot = await db.collection("admins").get();
    const missing = snapshot.docs.filter((document) => !document.data().email).map((document) => document.id);
    const emails = missing.length
      ? await getAuthEmails(missing).catch(() => new Map<string, string>())
      : new Map<string, string>();
    emails.set(session.uid, session.email);
    overview.members = snapshot.docs
      .map((document) => toTeamMember(document.id, document.data(), emails.get(document.id)))
      .filter((member): member is TeamMember => member !== null)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" }));
    const listed = new Set(overview.members.map((member) => member.email.toLowerCase()));
    overview.allowlistOnly = [...allowedStaffEmails()].filter((email) => !listed.has(email));
  } catch (cause) {
    console.error("Could not load the team", cause instanceof Error ? cause.message : "unknown error");
    overview.error = "Could not load the team. Refresh the page to try again.";
  }
  return overview;
}
