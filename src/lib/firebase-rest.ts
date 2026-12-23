import "server-only";

import { importPKCS8, SignJWT } from "jose";

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

type FirestoreValue = Record<string, unknown>;
type FirestoreFields = Record<string, FirestoreValue>;
type FirestoreDocumentData = Record<string, any>;
type FirestoreDocument = { name: string; fields?: FirestoreFields };

let parsedServiceAccount: ServiceAccount | undefined;
let cachedAccessToken: { value: string; expiresAt: number } | undefined;
let accessTokenRequest: Promise<string> | undefined;

function getServiceAccount(): ServiceAccount {
  if (parsedServiceAccount) return parsedServiceAccount;

  const rawValue = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawValue) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");

  let value = rawValue.trim();
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    if (first === '"') {
      try {
        const decoded = JSON.parse(value) as unknown;
        value = typeof decoded === "string" ? decoded : value.slice(1, -1);
      } catch {
        value = value.slice(1, -1);
      }
    } else {
      value = value.slice(1, -1);
    }
  }

  let account: Partial<ServiceAccount>;
  try {
    account = JSON.parse(value) as Partial<ServiceAccount>;
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service account JSON.");
  }

  if (!account.project_id || !account.client_email || !account.private_key) {
    throw new Error("Firebase service account JSON is missing required fields.");
  }

  parsedServiceAccount = {
    project_id: account.project_id,
    client_email: account.client_email,
    private_key: account.private_key.replace(/\\n/g, "\n"),
  };
  return parsedServiceAccount;
}

async function getGoogleAccessToken(): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  if (accessTokenRequest) return accessTokenRequest;

  accessTokenRequest = (async () => {
    const account = getServiceAccount();
    const signingKey = await importPKCS8(account.private_key, "RS256");
    const assertion = await new SignJWT({
      scope: [
        "https://www.googleapis.com/auth/datastore",
        "https://www.googleapis.com/auth/devstorage.read_write",
        "https://www.googleapis.com/auth/identitytoolkit",
      ].join(" "),
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(account.client_email)
      .setSubject(account.client_email)
      .setAudience("https://oauth2.googleapis.com/token")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(signingKey);

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      cache: "no-store",
    });
    const result = await response.json() as { access_token?: unknown; expires_in?: unknown; error_description?: unknown };
    if (!response.ok || typeof result.access_token !== "string") {
      throw new Error(typeof result.error_description === "string"
        ? result.error_description
        : `Google token exchange failed with HTTP ${response.status}.`);
    }

    const lifetimeSeconds = typeof result.expires_in === "number" ? result.expires_in : 3600;
    cachedAccessToken = { value: result.access_token, expiresAt: Date.now() + lifetimeSeconds * 1000 };
    return result.access_token;
  })();

  try {
    return await accessTokenRequest;
  } finally {
    accessTokenRequest = undefined;
  }
}

function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: "NULL_VALUE" };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  throw new Error(`Unsupported Firestore value: ${typeof value}`);
}

function encodeFields(data: Record<string, unknown>): FirestoreFields {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encodeValue(value)]));
}

function decodeValue(value: FirestoreValue): unknown {
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("bytesValue" in value) return value.bytesValue;
  if ("referenceValue" in value) return value.referenceValue;
  if ("geoPointValue" in value) return value.geoPointValue;
  if ("arrayValue" in value) {
    const arrayValue = value.arrayValue as { values?: FirestoreValue[] };
    return (arrayValue.values ?? []).map(decodeValue);
  }
  if ("mapValue" in value) {
    const mapValue = value.mapValue as { fields?: FirestoreFields };
    return decodeFields(mapValue.fields ?? {});
  }
  return undefined;
}

function decodeFields(fields: FirestoreFields = {}): FirestoreDocumentData {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)])) as FirestoreDocumentData;
}

export class GoogleApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(`Google API request failed (${status}): ${message}`);
  }
}

async function googleRequest(url: string, init: RequestInit = {}) {
  const accessToken = await getGoogleAccessToken();
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
    const message = typeof body?.error?.message === "string" ? body.error.message : response.statusText;
    throw new GoogleApiError(response.status, message);
  }

  return response;
}

function firestoreRoot() {
  const { project_id: projectId } = getServiceAccount();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function documentName(path: string) {
  return `${firestoreRoot()}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function encodeDocumentPath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function fieldMaskQuery(fieldPaths: string[]) {
  const query = new URLSearchParams();
  for (const fieldPath of fieldPaths) query.append("updateMask.fieldPaths", fieldPath);
  return query.toString();
}

async function readDocument(path: string) {
  const response = await googleRequest(documentName(path), { method: "GET" }).catch((error: unknown) => {
    if (error instanceof Error && error.message.startsWith("Google API request failed (404):")) return null;
    throw error;
  });
  return response ? await response.json() as FirestoreDocument : null;
}

function makeDocumentSnapshot(document: FirestoreDocument | null, id: string) {
  const data = document ? decodeFields(document.fields) : {};
  return {
    id,
    exists: Boolean(document),
    data: () => data,
    get: (field: string) => data?.[field],
  };
}

function makeDocumentReference(collection: string, id: string) {
  const path = `${collection}/${id}`;
  const name = documentName(path);
  return {
    id,
    path,
    get: async () => makeDocumentSnapshot(await readDocument(path), id),
    set: async (data: Record<string, unknown>, options?: { merge?: boolean }) => {
      const encoded = { fields: encodeFields(data) };
      const mask = options?.merge ? fieldMaskQuery(Object.keys(data)) : "";
      const suffix = mask ? `?${mask}` : "";
      await googleRequest(`${name}${suffix}`, { method: "PATCH", body: JSON.stringify(encoded) });
    },
    /** Like set, but fails if the document already exists. */
    create: async (data: Record<string, unknown>) => {
      await googleRequest(`${name}?currentDocument.exists=false`, {
        method: "PATCH",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
    },
    update: async (data: Record<string, unknown>) => {
      const mask = fieldMaskQuery(Object.keys(data));
      await googleRequest(`${name}?${mask}`, {
        method: "PATCH",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
    },
    delete: async () => {
      await googleRequest(name, { method: "DELETE" });
    },
  };
}

export async function getStaffFirestore() {
  return {
    collection(collectionName: string) {
      const collectionPath = encodeDocumentPath(collectionName);
      return {
        doc(id?: string) {
          return makeDocumentReference(collectionPath, id ?? crypto.randomUUID());
        },
        get: async () => {
          const docs: Array<ReturnType<typeof makeDocumentSnapshot>> = [];
          let pageToken: string | undefined;
          do {
            const query = new URLSearchParams({ pageSize: "1000" });
            if (pageToken) query.set("pageToken", pageToken);
            const response = await googleRequest(`${firestoreRoot()}/${collectionPath}?${query}`, { method: "GET" });
            const result = await response.json() as {
              documents?: FirestoreDocument[];
              nextPageToken?: string;
            };
            for (const document of result.documents ?? []) {
              const id = document.name.split("/").at(-1) ?? "";
              docs.push(makeDocumentSnapshot(document, decodeURIComponent(id)));
            }
            pageToken = result.nextPageToken;
          } while (pageToken);
          return { docs };
        },
      };
    },
    batch() {
      const writes: Array<Record<string, unknown>> = [];
      return {
        get size() {
          return writes.length;
        },
        update(reference: { path: string }, data: Record<string, unknown>) {
          writes.push({
            update: { name: documentName(reference.path), fields: encodeFields(data) },
            updateMask: { fieldPaths: Object.keys(data) },
          });
        },
        delete(reference: { path: string }) {
          writes.push({ delete: documentName(reference.path) });
        },
        commit: async () => {
          if (!writes.length) return;
          await googleRequest(`${firestoreRoot()}:commit`, {
            method: "POST",
            body: JSON.stringify({ writes }),
          });
        },
      };
    },
  };
}

/**
 * Reads a small collection in a transaction and deletes the document whose id
 * `choose` returns, or nothing when it returns null.
 */
export async function runFirestoreTransaction(
  collection: string,
  choose: (docs: Array<ReturnType<typeof makeDocumentSnapshot>>) => string | null
) {
  const root = firestoreRoot();
  const begin = await googleRequest(`${root}:beginTransaction`, {
    method: "POST",
    body: JSON.stringify({ options: { readWrite: {} } }),
  });
  const { transaction } = await begin.json() as { transaction: string };
  let committed = false;
  try {
    const docs: Array<ReturnType<typeof makeDocumentSnapshot>> = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({ pageSize: "300", transaction });
      if (pageToken) query.set("pageToken", pageToken);
      const response = await googleRequest(`${root}/${encodeDocumentPath(collection)}?${query}`, { method: "GET" });
      const result = await response.json() as { documents?: FirestoreDocument[]; nextPageToken?: string };
      for (const document of result.documents ?? []) {
        docs.push(makeDocumentSnapshot(document, decodeURIComponent(document.name.split("/").at(-1) ?? "")));
      }
      pageToken = result.nextPageToken;
    } while (pageToken);

    const id = choose(docs);
    if (id === null) return;
    const { project_id: projectId } = getServiceAccount();
    await googleRequest(`${root}:commit`, {
      method: "POST",
      body: JSON.stringify({
        transaction,
        writes: [{ delete: `projects/${projectId}/databases/(default)/documents/${collection}/${id}` }],
      }),
    });
    committed = true;
  } finally {
    if (!committed) {
      await googleRequest(`${root}:rollback`, { method: "POST", body: JSON.stringify({ transaction }) }).catch(() => undefined);
    }
  }
}

function authAccountsUrl(suffix = "") {
  const { project_id: projectId } = getServiceAccount();
  return `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts${suffix}`;
}

export async function findAuthUserByEmail(email: string) {
  const response = await googleRequest(authAccountsUrl(":lookup"), {
    method: "POST",
    body: JSON.stringify({ email: [email] }),
  });
  const result = await response.json() as { users?: Array<{ localId: string; emailVerified?: boolean }> };
  const user = result.users?.[0];
  return user ? { uid: user.localId, emailVerified: user.emailVerified === true } : null;
}

/** Looks up sign-in emails by uid, for records that do not store one. */
export async function getAuthEmails(uids: string[]) {
  const emails = new Map<string, string>();
  for (let start = 0; start < uids.length; start += 100) {
    const response = await googleRequest(authAccountsUrl(":lookup"), {
      method: "POST",
      body: JSON.stringify({ localId: uids.slice(start, start + 100) }),
    });
    const result = await response.json() as { users?: Array<{ localId: string; email?: string }> };
    for (const user of result.users ?? []) if (user.email) emails.set(user.localId, user.email);
  }
  return emails;
}

/**
 * The account facts a revocation check needs: whether the account is disabled,
 * and the instant before which its tokens are no longer valid.
 *
 * `validSince` moves forward when a password changes or when sessions are
 * revoked, and Identity Toolkit reports it as seconds in a string. A missing
 * value means "never revoked", which is 0.
 */
export async function getAuthUserSecurityState(uid: string) {
  const response = await googleRequest(authAccountsUrl(":lookup"), {
    method: "POST",
    body: JSON.stringify({ localId: [uid] }),
  });
  const result = await response.json() as {
    users?: Array<{ localId: string; disabled?: boolean; validSince?: string }>;
  };
  const user = result.users?.[0];
  if (!user) return null;
  const validSince = Number(user.validSince ?? 0);
  return {
    disabled: user.disabled === true,
    validSince: Number.isFinite(validSince) ? validSince : 0,
  };
}

/** Creates a sign-in account without a password. Returns its uid. */
export async function createAuthUser(user: { email: string; displayName: string }) {
  const response = await googleRequest(authAccountsUrl(), {
    method: "POST",
    body: JSON.stringify({ ...user, emailVerified: false, disabled: false }),
  });
  const result = await response.json() as { localId?: unknown };
  if (typeof result.localId !== "string" || !result.localId) throw new Error("Firebase did not return a user id.");
  return result.localId;
}

export async function deleteAuthUser(uid: string) {
  await googleRequest(authAccountsUrl(":delete"), { method: "POST", body: JSON.stringify({ localId: uid }) });
}

export async function uploadStaffObject(path: string, data: Uint8Array, contentType: string) {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucket) throw new Error("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not configured.");
  const accessToken = await getGoogleAccessToken();
  const query = new URLSearchParams({ uploadType: "media", name: path });
  const response = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?${query}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": contentType },
    body: new Uint8Array(data),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
    const message = typeof body?.error?.message === "string" ? body.error.message : response.statusText;
    throw new Error(`Cloud Storage upload failed (${response.status}): ${message}`);
  }
}

export async function deleteStaffObject(path: string) {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucket) throw new Error("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not configured.");
  const accessToken = await getGoogleAccessToken();
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}`;
  const response = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok && response.status !== 404) {
    const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
    const message = typeof body?.error?.message === "string" ? body.error.message : response.statusText;
    throw new Error(`Cloud Storage delete failed (${response.status}): ${message}`);
  }
}

function storageObjectUrl(path: string) {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucket) throw new Error("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not configured.");
  return `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}`;
}

/**
 * Opens an object for streaming rather than buffering it. Returns null when the
 * object does not exist, so callers can fall back to another path. A caller
 * that passes `ifNoneMatch` may get status 304 with no body, which it should
 * pass on to the browser.
 */
export async function openStaffObject(
  path: string,
  options: { ifNoneMatch?: string | null } = {}
): Promise<
  | {
      status: number;
      body: ReadableStream<Uint8Array> | null;
      contentType: string;
      etag: string | null;
      contentLength: string | null;
    }
  | null
> {
  const accessToken = await getGoogleAccessToken();
  const response = await fetch(`${storageObjectUrl(path)}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.ifNoneMatch ? { "If-None-Match": options.ifNoneMatch } : {}),
    },
    cache: "no-store",
  });

  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok && response.status !== 304) {
    await response.body?.cancel();
    throw new Error(`Cloud Storage read failed (${response.status}): ${response.statusText}`);
  }

  return {
    status: response.status,
    body: response.status === 304 ? null : response.body,
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
    etag: response.headers.get("etag"),
    contentLength: response.headers.get("content-length"),
  };
}

export async function downloadStaffObject(path: string) {
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucket) throw new Error("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not configured.");
  const accessToken = await getGoogleAccessToken();
  const query = new URLSearchParams({ alt: "media" });
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(path)}?${query}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
    const message = typeof body?.error?.message === "string" ? body.error.message : response.statusText;
    throw new Error(`Cloud Storage download failed (${response.status}): ${message}`);
  }
  return {
    data: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
  };
}
