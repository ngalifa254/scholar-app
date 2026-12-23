"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, type User } from "firebase/auth";
import { Eye, EyeOff } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { getFirebaseAuth } from "@/lib/firebase-client";
import { withBasePath } from "@/lib/base-path";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function formatError(cause: unknown) {
  if (cause && typeof cause === "object") {
    const detail = cause as { code?: unknown; name?: unknown; message?: unknown };
    const code = typeof detail.code === "string"
      ? detail.code
      : typeof detail.name === "string"
        ? detail.name
        : "UNKNOWN_ERROR";
    const message = typeof detail.message === "string" ? detail.message : String(cause);
    return `${code}: ${message}`;
  }

  return `UNKNOWN_ERROR: ${String(cause)}`;
}

/**
 * What the page is doing before it shows anything.
 *
 *  - `checking`: asking Firebase whether a session was restored. Brief, and
 *    shows a neutral line rather than the form, so the form does not flash up
 *    for staff who are about to be signed in automatically.
 *  - `handoff`: a user was found; exchanging their ID token for a session.
 *  - `form`: no user, or the hand-off was refused. The form is the fallback for
 *    every failure, so a refusal is never a dead end.
 */
type Phase = "checking" | "handoff" | "form";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [resetNotice, setResetNotice] = useState("");
  // Never starts visible: a reload, a mode switch and every sign-in attempt hide it again.
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>("checking");
  // One automatic attempt per mount, whatever happens. Without this a refusal
  // would re-trigger the effect and the page would retry for ever: the Firebase
  // user is still signed in after a refusal, because signing them out here
  // would sign them out of the website's admin dashboard too.
  const handoffAttempted = useRef(false);

  /** Where to go once a session exists. Only in-app paths, never an absolute URL. */
  const destination = useCallback(() => {
    const next = searchParams.get("next");
    return next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  }, [searchParams]);

  /**
   * Exchanges a signed-in Firebase user's ID token for the `__session` cookie.
   * Returns a refusal code, or null when the session was created.
   */
  const createSession = useCallback(async (user: User) => {
    const idToken = await user.getIdToken(true);
    const response = await fetch(withBasePath("/api/auth/session"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    if (response.ok) return null;
    const result = await response.json().catch(() => null);
    const code = typeof result?.code === "string" ? result.code : `HTTP_${response.status}`;
    const message = typeof result?.error === "string" ? result.error : response.statusText;
    return `${code}: ${message}`;
  }, []);

  // The automatic hand-off. Staff signed in to the website's admin dashboard at
  // wahomefoundation.com share this origin, and therefore this Firebase Auth
  // session, so they should not have to type their password a second time.
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    // Set up inside a nested function: a `setPhase` in the effect body itself
    // would be a synchronous cascading render, which lint rightly refuses.
    void (async () => {
      let auth;
      try {
        auth = getFirebaseAuth();
      } catch {
        // No Firebase configuration in the browser: nothing to hand off from.
        handoffAttempted.current = true;
        if (active) setPhase("form");
        return;
      }
      if (!active) return;

      unsubscribe = onAuthStateChanged(
        auth,
        (user) => {
          // Only the first answer matters; later ones are this component's own
          // sign-in, or a sign-out elsewhere, and must not start a second run.
          if (!active || handoffAttempted.current) return;
          handoffAttempted.current = true;

          if (!user) {
            setPhase("form");
            return;
          }

          setPhase("handoff");
          createSession(user)
            .then((refusal) => {
              if (!active) return;
              if (refusal) {
                // Deliberately no signOut: on the shared origin it would sign
                // the person out of the website's admin dashboard as well.
                setError(refusal);
                setPhase("form");
                return;
              }
              router.replace(destination());
              router.refresh();
            })
            .catch((cause) => {
              if (!active) return;
              setError(formatError(cause));
              setPhase("form");
            });
        },
        () => {
          if (!active) return;
          handoffAttempted.current = true;
          setPhase("form");
        }
      );
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [createSession, destination, router]);

  function switchMode(next: "signin" | "reset") {
    setMode(next);
    setError("");
    setResetNotice("");
    setShowPassword(false);
  }

  async function handleReset(email: string) {
    setBusy(true);
    setError("");
    setResetNotice("");
    const notice = `If ${email} has an account, a link to set a new password is on its way. It expires in 1 hour.`;
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email);
      setResetNotice(notice);
    } catch (cause) {
      const code = cause && typeof cause === "object" && "code" in cause ? cause.code : "";
      // Same answer as success, so the form never reveals who has an account.
      if (code === "auth/user-not-found") setResetNotice(notice);
      else if (code === "auth/too-many-requests") setError("Too many requests. Wait a few minutes and try again.");
      else setError("The email could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (mode === "reset") {
      await handleReset(String(formData.get("email") ?? "").trim());
      return;
    }
    setBusy(true);
    setError("");

    try {
      const credential = await signInWithEmailAndPassword(
        getFirebaseAuth(),
        String(formData.get("email") ?? "").trim(),
        String(formData.get("password") ?? "")
      );
      const refusal = await createSession(credential.user);
      if (refusal) {
        // The Firebase sign-in itself succeeded, so the session stays: this
        // origin's Firebase session is shared with the website's admin
        // dashboard, and signing out here would end that one too.
        setError(refusal);
        return;
      }

      router.replace(destination());
      router.refresh();
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      setBusy(false);
      setShowPassword(false);
    }
  }

  if (phase !== "form") {
    return (
      <div className="w-full max-w-sm">
        <p role="status" className="text-sm text-muted-foreground">
          {phase === "handoff" ? "Signing you in…" : "Loading sign in…"}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">{mode === "reset" ? "Set a new password" : "Staff sign in"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "reset" ? "We will email you a link to choose a password." : "Use your Wahome Foundation staff account."}
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        {mode === "signin" && <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="password">Password</Label>
            <button type="button" onClick={() => switchMode("reset")} className="cursor-pointer rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              aria-controls="password"
              className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>}
        {resetNotice && <p role="status" className="rounded-md bg-leaf-soft px-4 py-2.5 text-sm">{resetNotice}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {mode === "reset" ? (busy ? "Sending…" : "Send link") : (busy ? "Signing in…" : "Sign in")}
        </Button>
        {mode === "reset" && (
          <Button type="button" variant="ghost" className="w-full" onClick={() => switchMode("signin")}>Back to sign in</Button>
        )}
      </form>
    </div>
  );
}
