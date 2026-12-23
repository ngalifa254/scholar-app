import "server-only";

import { createRemoteJWKSet, jwtVerify } from "jose";

import { getAuthUserSecurityState } from "./firebase-rest";

export const FIREBASE_PROJECT_ID = "wahome-foundation";

const firebaseSigningKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

export async function verifyFirebaseIdToken(idToken: string) {
  const { payload, protectedHeader } = await jwtVerify(idToken, firebaseSigningKeys, {
    algorithms: ["RS256"],
    audience: FIREBASE_PROJECT_ID,
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    requiredClaims: ["sub", "auth_time"],
  });

  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("Firebase ID token is missing its subject.");
  }

  return { payload, protectedHeader, uid: payload.sub };
}

/** Why a token was refused after its signature checked out. Safe to log. */
export type TokenRevocationRefusal =
  | "ACCOUNT_NOT_FOUND"
  | "ACCOUNT_DISABLED"
  | "TOKEN_REVOKED";

/**
 * The revocation half of `checkRevoked`.
 *
 * `jwtVerify` above proves a token was signed by Google for this project and
 * has not expired. It cannot know that the account was since disabled, or that
 * its sessions were revoked — a password change or an explicit revocation moves
 * `validSince` forward, and every token minted before that instant must stop
 * being accepted. firebase-admin's `verifyIdToken(token, true)` does this with
 * one extra account read; so does this, over the REST client the rest of the
 * app already uses, with the `identitytoolkit` scope its access token carries.
 *
 * Returns `null` when the token is still good, or the reason it is not.
 */
export async function checkIdTokenNotRevoked(
  uid: string,
  authTime: number
): Promise<TokenRevocationRefusal | null> {
  const account = await getAuthUserSecurityState(uid);
  if (!account) return "ACCOUNT_NOT_FOUND";
  if (account.disabled) return "ACCOUNT_DISABLED";
  // Equal is fine: validSince is the first second at which tokens count again.
  if (account.validSince > 0 && authTime < account.validSince) return "TOKEN_REVOKED";
  return null;
}
