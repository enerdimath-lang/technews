"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";

export async function api<T = unknown>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error("Could not reach the server. Check your connection.");
  }
  const data = await response.json().catch(() => null);
  // The session ended: reloading lets the server send the browser to the sign-in page.
  if (response.status === 401 && path !== "/api/auth/login") window.location.reload();
  if (!response.ok) throw new Error(data?.error ?? (response.status === 504 ? "That took too long. Try again." : "Something went wrong. Try again."));
  return data as T;
}

/** Runs a request, tracks its state and refreshes server data afterwards. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (work: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await work();
        startTransition(() => router.refresh());
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [router],
  );
  return { run, busy: busy || refreshing, error };
}
