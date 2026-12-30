/**
 * Whether a string is safe to use as a `roles/{roleId}` document id.
 *
 * The ids come out of an `admins/{uid}` document's `roles` array, which a
 * superadmin edits through the team screen and which anyone with Firebase
 * console access can edit by hand. They are then interpolated into a Firestore
 * REST URL by `firebase-rest.ts`, which encodes each path segment but splits
 * the path on "/" first -- so a value containing a slash becomes extra
 * segments, and `..` survives `encodeURIComponent` untouched and is then
 * normalised away by `fetch`. A role id of `../admins/<uid>` would therefore
 * read an admin record instead of a role.
 *
 * Nothing worse than a read, and a read whose `permissions` field would be
 * missing anyway, but a path-traversal primitive is not worth keeping for the
 * sake of ids that are invalid Firestore document ids in the first place.
 *
 * These are Firestore's own rules for a document id, which is what this is:
 * not empty, at most 1500 bytes, no "/", not "." or "..", and not of the form
 * `__.*__`, which Firestore reserves.
 */
export function isUsableRoleId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value === "." || value === "..") return false;
  if (value.includes("/")) return false;
  if (/^__.*__$/.test(value)) return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return new TextEncoder().encode(value).length <= 1500;
}
