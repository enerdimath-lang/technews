"use client";

import { Bookmark, BookmarkCheck, Check, ExternalLink, PenLine } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { DraftDialog } from "@/modules/shared/components/DraftDialog";
import { ErrorText, TONES } from "@/modules/shared/components/ui";
import type { NewsItem } from "@/generated/prisma/client";
import { CATEGORIES } from "@/modules/shared/constants";
import { formatDate } from "@/modules/shared/dates";

export function NewsCard({ item }: { item: NewsItem }) {
  const { run, busy, error } = useAction();
  const [drafting, setDrafting] = useState(false);
  const category = CATEGORIES[item.category];
  const patch = (body: Partial<Pick<NewsItem, "isRead" | "isBookmarked">>) => run(() => api(`/api/news/${item.id}`, "PATCH", body));

  return (
    <article className={`card flex min-w-0 flex-col p-5 ${item.isRead ? "opacity-70" : ""}`}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
        <span className={`font-semibold ${TONES[category.tone]}`}>{category.label}</span>
        <span>{item.source}, {formatDate(item.publishedAt)}</span>
      </p>
      <h3 className="mt-2 text-lg leading-snug font-bold text-balance break-words">
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {item.plainTitle}<ExternalLink size={14} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" />
        </a>
      </h3>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed break-words marker:text-muted">
        {item.summaryBullets.slice(0, 3).map((bullet, i) => <li key={i}>{bullet}</li>)}
      </ul>
      <div className="mt-auto pt-4">
        <p className="rounded-lg bg-sunken px-3.5 py-3 text-sm leading-relaxed"><strong>Interview talking point: </strong>{item.talkingPoint}</p>
        <p className="mt-2 px-0.5 text-sm leading-relaxed text-muted"><strong className="text-ink">Use it: </strong>{item.actionableTip}</p>
      </div>
      {item.toolTags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{item.toolTags.map((t) => <span key={t} className="chip">{t}</span>)}</div>}
      <div className="flex flex-wrap gap-2 pt-4">
        <button disabled={busy} aria-pressed={item.isBookmarked} title="Also adds it to your roadmap" onClick={() => patch({ isBookmarked: !item.isBookmarked })} className="btn">
          {item.isBookmarked ? <BookmarkCheck size={16} className="text-accent" /> : <Bookmark size={16} />}{item.isBookmarked ? "Saved" : "Save"}
        </button>
        <button disabled={busy} aria-pressed={item.isRead} onClick={() => patch({ isRead: !item.isRead })} className="btn"><Check size={16} />{item.isRead ? "Mark unread" : "Mark read"}</button>
        <button onClick={() => setDrafting(true)} className="btn"><PenLine size={16} />Draft post</button>
      </div>
      <ErrorText>{error}</ErrorText>
      <DraftDialog title="LinkedIn post and outreach hook" endpoint="/api/ai/repurpose" id={item.id} open={drafting} onClose={() => setDrafting(false)} />
    </article>
  );
}
