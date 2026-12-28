"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";

type Job = { title: string; company: string; url: string; location: string; jobType: string; description: string };

const roleType = (jobType: string) => (/freelance/i.test(jobType) ? "FREELANCE" : /contract|temporary/i.test(jobType) ? "CONTRACT" : /part/i.test(jobType) ? "PART_TIME" : "FULL_TIME");

/** Copies a Job Finder match into Opportunities, where pitches, LinkedIn notes and follow-up reminders live. */
export function TrackButton({ job, tracked }: { job: Job; tracked: boolean }) {
  const { run, busy, error } = useAction();
  const [done, setDone] = useState(tracked);
  if (done) return <span className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-accent"><Check size={16} />In Opportunities</span>;
  const track = async () => {
    const ok = await run(() => api("/api/opportunities", "POST", { title: job.title.slice(0, 200), company: job.company.slice(0, 100), url: job.url, roleType: roleType(job.jobType), location: job.location.slice(0, 80), description: job.description.slice(0, 5000) }));
    if (ok) setDone(true);
  };
  return (
    <div>
      <button onClick={track} disabled={busy} className="btn"><Plus size={16} />{busy ? "Adding…" : "Track in Opportunities"}</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
