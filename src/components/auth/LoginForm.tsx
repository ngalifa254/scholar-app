"use client";

import { FormEvent, useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { getFirebaseAuth } from "@/lib/firebase-client";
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

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [resetNotice, setResetNotice] = useState("");

  function switchMode(next: "signin" | "reset") {
    setMode(next);
    setError("");
    setResetNotice("");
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
      const auth = getFirebaseAuth();
      const credential = await signInWithEmailAndPassword(
        auth,
        String(formData.get("email") ?? "").trim(),
        String(formData.get("password") ?? "")
      );
      const idToken = await credential.user.getIdToken(true);
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const result = await response.json().catch(() => null);

      if (!response.ok) {
        const code = typeof result?.code === "string" ? result.code : `HTTP_${response.status}`;
        const message = typeof result?.error === "string" ? result.error : response.statusText;
        setError(`${code}: ${message}`);
        try {
          await signOut(auth);
        } catch {
          // Keep the session creation failure visible to the user.
        }
        return;
      }

      await signOut(auth);
      const next = searchParams.get("next");
      router.replace(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch (cause) {
      setError(formatError(cause));
      try {
        await signOut(getFirebaseAuth());
      } catch {
        // Firebase configuration may be missing during initial setup.
      }
    } finally {
      setBusy(false);
    }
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
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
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
