"use server";

import { revalidatePath } from "next/cache";
import {
  createAuthUser,
  deleteAuthUser,
  findAuthUserByEmail,
  getStaffFirestore,
  GoogleApiError,
  runFirestoreTransaction,
} from "./firebase-rest";
import { requireStaffSession } from "./staff-auth";
import { deniedMessage } from "./access";
import { isStaffRole, removalBlocker, type TeamMember } from "./team-rules";

const NO_PERMISSION = deniedMessage("team.manage");

export async function addTeamMember(input: {
  displayName: string;
  email: string;
  role: string;
}): Promise<{ member?: TeamMember; needsPasswordEmail?: boolean; error?: string }> {
  // Re-checked here, against the permission rather than the session's derived
  // flag: this is a public endpoint, and hiding /team is not the control.
  const session = await requireStaffSession();
  if (!session.permissions.has("team.manage")) return { error: NO_PERMISSION };

  const displayName = String(input?.displayName ?? "").trim();
  const email = String(input?.email ?? "").trim().toLowerCase();
  const role = input?.role;
  if (!displayName || displayName.length > 120) return { error: "Enter a name of up to 120 characters." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!isStaffRole(role)) return { error: "Choose a role." };
  // The last role comparison in a server action, now a named permission. It
  // is unreachable while team.manage is superadmin-only, and kept because that
  // is a fact about today's role table rather than about this action.
  if (role === "superadmin" && !session.permissions.has("team.manage_superadmins")) {
    return { error: deniedMessage("team.manage_superadmins") };
  }

  let createdUid: string | undefined;
  try {
    const db = await getStaffFirestore();
    let uid: string;
    const existing = await findAuthUserByEmail(email);
    if (existing) {
      if ((await db.collection("admins").doc(existing.uid).get()).exists) {
        return { error: "This person is already on the team." };
      }
      // Anyone can register an unused address with Firebase. Only reuse an
      // account whose owner is proven.
      if (!existing.emailVerified) {
        return { error: "A sign-in account already uses this email, but the address was never confirmed. Delete it in Firebase Authentication, then add them again." };
      }
      uid = existing.uid;
    } else {
      uid = createdUid = await createAuthUser({ email, displayName });
    }

    await db.collection("admins").doc(uid).create({
      email,
      displayName,
      role,
      createdBy: session.uid,
      createdAt: new Date(),
    });
    revalidatePath("/team");
    return { member: { id: uid, displayName, email, role }, needsPasswordEmail: !existing };
  } catch (cause) {
    if (createdUid) {
      await deleteAuthUser(createdUid).catch(() => {
        console.error("Could not roll back a partly created team account", createdUid);
      });
    }
    console.error("Could not add a team member", cause instanceof Error ? cause.message : "unknown error");
    if (cause instanceof GoogleApiError && cause.status === 403) {
      return { error: "The server's Firebase account is not allowed to create users. Give it the Firebase Authentication Admin role in Google Cloud." };
    }
    return { error: "Could not add this person. Please try again." };
  }
}

export async function removeTeamMember(targetUid: string): Promise<{ error?: string }> {
  const session = await requireStaffSession();
  if (!session.permissions.has("team.manage")) return { error: NO_PERMISSION };
  if (typeof targetUid !== "string" || !targetUid || targetUid.length > 128 || targetUid.includes("/")) {
    return { error: "Choose a team member to remove." };
  }

  let blocker: string | null = null;
  try {
    // In a transaction so two superadmins cannot remove each other at once.
    await runFirestoreTransaction("admins", (docs) => {
      const target = docs.find((document) => document.id === targetUid);
      if (!target) {
        blocker = "This team member was already removed.";
        return null;
      }
      blocker = removalBlocker({
        callerUid: session.uid,
        callerRole: session.role,
        targetUid,
        targetRole: target.data().role,
        superadminCount: docs.filter((document) => document.data().role === "superadmin").length,
      });
      // Deleting the `admins` record is now the whole of it: with the email
      // allowlist gone, there is no second place that could still let them in.
      return blocker ? null : targetUid;
    });
  } catch (cause) {
    console.error("Could not remove a team member", cause instanceof Error ? cause.message : "unknown error");
    return { error: "Could not remove this person. Please try again." };
  }
  if (blocker) return { error: blocker };

  // Access has already ended: every request checks the role record.
  await deleteAuthUser(targetUid).catch((cause) => {
    console.error("Role removed but the sign-in account remains", targetUid, cause instanceof Error ? cause.message : "unknown error");
  });
  revalidatePath("/team");
  return {};
}
