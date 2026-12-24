"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { Dialog, ErrorText } from "@/modules/shared/components/ui";
import { ROLE_TYPES, ROLE_TYPE_KEYS } from "@/modules/shared/constants";

/** For leads the feeds cannot see: a referral, a LinkedIn post, a client who messaged you. */
export function AddLead() {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const ok = await run(() =>
      api("/api/opportunities", "POST", {
        title: value("title"), company: value("company"), url: value("url") || undefined, roleType: value("roleType"),
        location: value("location") || undefined, description: value("description") || undefined, alreadySent: form.get("alreadySent") === "on",
      }),
    );
    if (ok) setOpen(false);
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn"><Plus size={16} />Add a lead</button>
      <Dialog title="Add a job or outreach lead" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="grid gap-4 text-sm font-semibold">
          <label className="grid gap-1.5">Role or project<input name="title" required maxLength={200} autoFocus className="field font-normal" /></label>
          <label className="grid gap-1.5">Company or client<input name="company" required maxLength={100} className="field font-normal" /></label>
          <label className="grid gap-1.5">Link (optional)<input name="url" type="url" placeholder="https://" className="field font-normal" /></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="grid gap-1.5">Type<select name="roleType" defaultValue="FREELANCE" className="field font-normal">{ROLE_TYPE_KEYS.map((t) => <option key={t} value={t}>{ROLE_TYPES[t]}</option>)}</select></label>
            <label className="grid gap-1.5">Location<input name="location" maxLength={80} placeholder="Remote" className="field font-normal" /></label>
          </div>
          <label className="grid gap-1.5">What they need (optional)<textarea name="description" rows={4} maxLength={5000} className="field font-normal" /></label>
          <label className="flex items-center gap-2 font-normal"><input name="alreadySent" type="checkbox" className="size-4 accent-accent" />I already applied or sent a pitch today</label>
          <ErrorText>{error}</ErrorText>
          <div><button disabled={busy} className="btn btn-primary">{busy ? "Scoring and saving…" : "Add lead"}</button></div>
        </form>
      </Dialog>
    </>
  );
}
