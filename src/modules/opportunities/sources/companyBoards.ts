import { fetchJson } from "@/modules/shared/http";
import { log } from "@/modules/shared/logger";
import { inBatches } from "@/modules/shared/run";
import { cleanFeedText, safeUrl, truncate } from "@/modules/shared/text";
import type { RawJob } from "@/modules/opportunities/ingestor";

/**
 * Career pages read straight from each company's applicant-tracking system.
 * The list came from the old job aggregator's directory of email, messaging and
 * marketing-automation companies; every address was checked on 24 Dec 2026.
 * Add a company by finding its board slug in the careers URL. A board that
 * moves is logged as "jobs.company_board_failed" and skipped.
 */
type Board = { company: string; ats: "greenhouse" | "lever" | "ashby"; slug: string };

export const COMPANY_BOARDS: Board[] = [
  { company: "Twilio (SendGrid)", ats: "greenhouse", slug: "twilio" },
  { company: "ActiveCampaign (Postmark)", ats: "lever", slug: "activecampaign" },
  { company: "HubSpot", ats: "greenhouse", slug: "hubspotjobs" },
  { company: "Klaviyo", ats: "greenhouse", slug: "klaviyo" },
  { company: "Braze", ats: "greenhouse", slug: "braze" },
  { company: "Iterable", ats: "ashby", slug: "iterable" },
  { company: "Notion", ats: "ashby", slug: "notion" },
];

/** Big companies list hundreds of roles. Only titles near your stack are read in full. */
const TARGET_TITLE = /\b(forward[- ]deployed|solutions? engineer|implementation|integration|deliverability|e-?mail|messaging|smtp|automation|ai|llm|agent|node|typescript|full[- ]?stack|backend|back-end|platform|seo|growth|developer|support engineer)\b/i;

type Listing = { title?: string; url?: string; location?: string; html?: string; text?: string; posted?: string | number | null };

async function listings({ ats, slug }: Board): Promise<Listing[]> {
  if (ats === "greenhouse") {
    type Row = { title?: string; absolute_url?: string; location?: { name?: string }; content?: string; updated_at?: string; first_published?: string };
    const { jobs } = await fetchJson<{ jobs?: Row[] }>(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
    return (jobs ?? []).map((j) => ({ title: j.title, url: j.absolute_url, location: j.location?.name, html: j.content, posted: j.first_published ?? j.updated_at }));
  }
  if (ats === "lever") {
    type Row = { text?: string; hostedUrl?: string; categories?: { location?: string; commitment?: string }; descriptionPlain?: string; createdAt?: number };
    const rows = await fetchJson<Row[]>(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    return rows.map((j) => ({ title: j.text, url: j.hostedUrl, location: j.categories?.location, text: `${j.categories?.commitment ?? ""}\n${j.descriptionPlain ?? ""}`, posted: j.createdAt }));
  }
  type Row = { title?: string; jobUrl?: string; location?: string; employmentType?: string; descriptionPlain?: string; publishedAt?: string; isRemote?: boolean };
  const { jobs } = await fetchJson<{ jobs?: Row[] }>(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
  return (jobs ?? []).map((j) => ({ title: j.title, url: j.jobUrl, location: j.isRemote ? `Remote (${j.location ?? "see listing"})` : j.location, text: `${j.employmentType ?? ""}\n${j.descriptionPlain ?? ""}`, posted: j.publishedAt }));
}

export async function companyBoards(): Promise<RawJob[]> {
  let failed = 0;
  const pages = await inBatches(COMPANY_BOARDS, 1, 4, async ([board]) => {
    try {
      return (await listings(board!)).flatMap((row): RawJob[] => {
        const url = safeUrl(row.url);
        if (!url || !row.title || !TARGET_TITLE.test(row.title)) return [];
        const posted = new Date(row.posted ?? NaN);
        return [{
          title: truncate(cleanFeedText(row.title), 140), company: board!.company, url, source: "Company careers",
          location: truncate(row.location?.trim() || "See listing", 80),
          description: truncate(row.html ? cleanFeedText(row.html) : (row.text ?? "").trim(), 5000) || row.title,
          // A board that gives no date still lists open roles, so they count as current.
          salaryOrRate: null, postedAt: Number.isNaN(posted.getTime()) ? new Date() : posted,
        }];
      });
    } catch (error) {
      failed++;
      log.warn("jobs.company_board_failed", { company: board!.company, ats: board!.ats, error: (error as Error).message });
      return [];
    }
  });
  // One renamed board should not flag the whole source; all of them failing should.
  if (failed === COMPANY_BOARDS.length) throw new Error("No company career page could be read");
  return pages.flat();
}
