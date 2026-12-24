"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";

export function LoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", "POST", { password: new FormData(event.currentTarget).get("password") });
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-6">
      <label htmlFor="password" className="text-sm font-semibold">Password or PIN</label>
      <input id="password" name="password" type="password" required autoFocus autoComplete="current-password" className="field mt-1.5" />
      <ErrorText>{error}</ErrorText>
      <button disabled={busy} className="btn btn-primary mt-4 w-full">{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
