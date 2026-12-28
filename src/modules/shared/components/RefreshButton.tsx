"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import type { JobSummary } from "@/modules/shared/sync";

export function RefreshButton() {
  const { run, busy, error } = useAction();
  const [message, setMessage] = useState<string | null>(null);
  const refresh = () => {
    setMessage(null);
    return run(async () => {
      const { runs } = await api<{ runs: JobSummary[] }>("/api/sync", "POST");
      const failed = runs.filter((r) => r.status === "FAILED");
      if (failed.length === runs.length) throw new Error(failed[0]?.errorMessage ?? "The refresh failed.");
      if (runs.every((r) => r.status === "SKIPPED")) return setMessage("A refresh is already running.");
      const saved = (type: string) => runs.find((r) => r.jobType === type)?.itemsSaved ?? 0;
      setMessage(`Added ${saved("NEWS")} stories and ${saved("JOBS")} opportunities.`);
    });
  };
  return (
    <div className="sm:text-right">
      <button onClick={refresh} disabled={busy} className="btn">
        <RefreshCw size={16} className={busy ? "animate-spin" : ""} />{busy ? "Refreshing, up to 2 minutes…" : "Refresh now"}
      </button>
      <p aria-live="polite" className="mt-1 text-sm text-muted">{message}</p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
