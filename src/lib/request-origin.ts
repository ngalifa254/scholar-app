import "server-only";

/**
 * Decides whether a state-changing request may be accepted, by exact-matching
 * the browser's `Origin` header against a configured allowlist.
 *
 * Behind a reverse proxy (Firebase App Hosting serves the app from Cloud Run)
 * `request.url` carries the internal host and scheme, not the public ones, so
 * comparing `Origin` with `new URL(request.url).origin` always fails there.
 * `ALLOWED_ORIGINS` names the public origins instead.
 *
 * `x-forwarded-host` and `x-forwarded-proto` are deliberately not consulted:
 * a client can send either, and nothing downstream guarantees the proxy
 * overwrites them, so trusting them would let a caller name its own origin.
 */

/** Configured public origins, e.g. `https://example.com`. Empty when unset. */
export function allowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    // Tolerate stray whitespace and a trailing slash in configuration only;
    // the incoming Origin header is still matched exactly.
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // A state-changing request with no Origin header is refused, as before.
  if (!origin) return false;

  const configured = allowedOrigins();
  if (configured.length > 0) return configured.includes(origin);

  // No allowlist configured: local development, where nothing proxies the
  // request, so the request's own origin is accurate.
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
