"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/components/client";
import { Dialog, ErrorText } from "@/components/ui";
import { DAILY_FOCUS_MINUTES, RESOURCE_TYPES, RESOURCE_TYPE_KEYS } from "@/lib/constants";

export function AddLearning({ tracks }: { tracks: string[] }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const ok = await run(() =>
      api("/api/learning", "POST", {
        title: value("title"), url: value("url"), track: value("track"), resourceType: value("resourceType"),
        tags: value("tags").split(",").map((t) => t.trim()).filter(Boolean), estimatedMinutes: Number(value("minutes")),
      }),
    );
    if (ok) setOpen(false);
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary"><Plus size={16} />Add resource</button>
      <Dialog title="Add a learning resource" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="grid gap-4 text-sm font-semibold">
          <label className="grid gap-1.5">Title<input name="title" required maxLength={200} autoFocus className="field font-normal" /></label>
          <label className="grid gap-1.5">Link (YouTube, GitHub, docs)<input name="url" type="url" placeholder="https://" className="field font-normal" /></label>
          <label className="grid gap-1.5">Track<input name="track" required maxLength={100} list="tracks" defaultValue={tracks[0]} className="field font-normal" /></label>
          <datalist id="tracks">{tracks.map((t) => <option key={t} value={t} />)}</datalist>
          <div className="grid grid-cols-2 gap-4">
            <label className="grid gap-1.5">Type<select name="resourceType" defaultValue="VIDEO" className="field font-normal">{RESOURCE_TYPE_KEYS.map((t) => <option key={t} value={t}>{RESOURCE_TYPES[t]}</option>)}</select></label>
            <label className="grid gap-1.5">Minutes<input name="minutes" type="number" min={5} max={600} required defaultValue={DAILY_FOCUS_MINUTES} className="field font-normal" /></label>
          </div>
          <label className="grid gap-1.5">Tags, separated by commas<input name="tags" className="field font-normal" /></label>
          <ErrorText>{error}</ErrorText>
          <div><button disabled={busy} className="btn btn-primary">{busy ? "Adding…" : "Add resource"}</button></div>
        </form>
      </Dialog>
    </>
  );
}
