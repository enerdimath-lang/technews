import Parser from "rss-parser";
import { db } from "@/modules/shared/db";
import { fetchJson, fetchText } from "@/modules/shared/http";
import { ROLE_TYPE_KEYS, SAMPLE_SOURCE } from "@/modules/shared/constants";
import { basicJobScore, boostForSize, detectRoleType } from "@/modules/opportunities/heuristics";
import { scoreJobs } from "@/modules/opportunities/llm";
import { inBatches, type IngestResult } from "@/modules/shared/run";
import { cleanFeedText, safeUrl, stripHtml, truncate } from "@/modules/shared/text";
import { companyBoards } from "@/modules/opportunities/sources/companyBoards";

export type RawJob = { title: string; company: string; location: string; url: string; source: string; description: string; salaryOrRate: string | null; postedAt: Date };

const DAY = 86_400_000;
const MAX_AGE_DAYS = 35;
const MAX_NEW_PER_RUN = 50;
const MIN_BASIC_SCORE = 30;
/** Places kept for each of freelance, contract and part-time, so full-time roles cannot crowd them out. */
const RESERVED_PER_TYPE = 8;

/** The employment type goes on the first line, where labelledRoleType() reads it. */
const describe = (type: string | undefined, ...parts: string[]) => truncate([type || "Not stated", ...parts].join("\n"), 5000);
const remoteIn = (place: string | undefined) => (place ? `Remote (${truncate(place, 60)})` : "Remote (Worldwide)");

async function remoteOk(): Promise<RawJob[]> {
  type Row = { position?: string; company?: string; location?: string; url?: string; date?: string; description?: string; tags?: string[]; salary_min?: number; salary_max?: number };
  const rows = await fetchJson<Row[]>("https://remoteok.com/api");
  return rows.flatMap((r) => {
    const url = safeUrl(r.url);
    if (!url || !r.position) return []; // The first row is their terms of use.
    const money = (n: number) => `$${Math.round(n / 1000)}k`;
    return [{
      title: stripHtml(r.position), company: stripHtml(r.company || "Unknown company"), location: stripHtml(r.location ?? "") || "Remote", url, source: "Remote OK",
      description: truncate(`${stripHtml(r.description ?? "")}\nTags: ${(r.tags ?? []).join(", ")}`, 5000),
      salaryOrRate: r.salary_min && r.salary_max ? `${money(r.salary_min)} - ${money(r.salary_max)}` : null,
      postedAt: new Date(r.date ?? Date.now()),
    }];
  });
}

const wwrParser = new Parser({ customFields: { item: ["region", "skills", "type", "description"] } });

async function wwrFeed(path: string): Promise<RawJob[]> {
  const feed = await wwrParser.parseString(await fetchText(`https://weworkremotely.com/${path}.rss`));
  return feed.items.flatMap((item) => {
    const extra = item as { region?: string; skills?: string; type?: string; description?: string };
    const url = safeUrl(item.link);
    if (!url || !item.title) return [];
    const split = item.title.indexOf(": ");
    return [{
      title: item.title.slice(split > 0 ? split + 2 : 0), company: split > 0 ? item.title.slice(0, split) : "Unknown company",
      location: extra.region ? `Remote (${extra.region})` : "Remote", url, source: "We Work Remotely",
      description: describe(extra.type, `Skills: ${extra.skills ?? ""}`, stripHtml(extra.description ?? "")),
      salaryOrRate: null, postedAt: new Date(item.isoDate ?? Date.now()),
    }];
  });
}

const weWorkRemotely = () => wwrFeed("remote-jobs");

/** WWR has no contract or freelance feed, so this picks those roles out of its full category feeds. */
async function wwrContract(): Promise<RawJob[]> {
  const feeds = await Promise.all(["full-stack-programming", "sales-and-marketing"].map((c) => wwrFeed(`categories/remote-${c}-jobs`)));
  return feeds.flat().filter((job) => detectRoleType(job.title, job.description) !== "FULL_TIME");
}

async function remotive(): Promise<RawJob[]> {
  type Row = { url?: string; title?: string; company_name?: string; job_type?: string; publication_date?: string; candidate_required_location?: string; salary?: string; description?: string; tags?: string[] };
  const { jobs } = await fetchJson<{ jobs: Row[] }>("https://remotive.com/api/remote-jobs");
  return jobs.flatMap((r) => {
    const url = safeUrl(r.url);
    if (!url || !r.title) return [];
    return [{
      title: cleanFeedText(r.title), company: cleanFeedText(r.company_name || "Unknown company"), location: remoteIn(r.candidate_required_location), url, source: "Remotive",
      description: describe(r.job_type, `Skills: ${(r.tags ?? []).join(", ")}`, stripHtml(r.description ?? "")),
      salaryOrRate: r.salary ? truncate(r.salary, 60) : null, postedAt: new Date(`${r.publication_date}Z`),
    }];
  });
}

async function jobicy(): Promise<RawJob[]> {
  type Row = { url?: string; jobTitle?: string; companyName?: string; jobType?: string[]; jobGeo?: string; jobDescription?: string; pubDate?: string };
  const { jobs } = await fetchJson<{ jobs: Row[] }>("https://jobicy.com/api/jobs?count=100");
  return jobs.flatMap((r) => {
    const url = safeUrl(r.url);
    if (!url || !r.jobTitle) return [];
    return [{
      title: cleanFeedText(r.jobTitle), company: cleanFeedText(r.companyName || "Unknown company"), location: remoteIn(r.jobGeo), url, source: "Jobicy",
      // A role can list several types; the most flexible one is the useful label.
      description: describe(r.jobType?.find((t) => !/full/i.test(t)) ?? r.jobType?.[0], stripHtml(r.jobDescription ?? "")),
      salaryOrRate: null, postedAt: new Date(r.pubDate ?? ""),
    }];
  });
}

/** A general board with many European and remote roles. Its search parameter does not filter, so the scoring does. */
async function arbeitnow(): Promise<RawJob[]> {
  type Row = { title?: string; company_name?: string; location?: string; remote?: boolean; job_types?: string[]; url?: string; created_at?: number | string; tags?: string[]; description?: string };
  const { data } = await fetchJson<{ data?: Row[] }>("https://www.arbeitnow.com/api/job-board-api");
  return (data ?? []).flatMap((r) => {
    const url = safeUrl(r.url);
    if (!url || !r.title) return [];
    return [{
      title: cleanFeedText(r.title), company: cleanFeedText(r.company_name || "Unknown company"), url, source: "Arbeitnow",
      location: r.remote ? remoteIn(r.location) : truncate(r.location || "On-site", 80),
      description: describe(r.job_types?.[0], `Skills: ${(r.tags ?? []).join(", ")}`, stripHtml(r.description ?? "")),
      salaryOrRate: null, postedAt: new Date(typeof r.created_at === "number" ? r.created_at * 1000 : r.created_at ?? ""),
    }];
  });
}

const jobspressoParser = new Parser({
  customFields: { item: [["job_listing:location", "place"], ["job_listing:job_type", "type"], ["job_listing:job_category", "category"], ["job_listing:company", "company"], "description"] },
});

async function jobspresso(): Promise<RawJob[]> {
  type Extra = { place?: string; type?: string; category?: string; company?: string; description?: string; "content:encoded"?: string };
  const feed = await jobspressoParser.parseString(await fetchText("https://jobspresso.co/?feed=job_feed"));
  return feed.items.flatMap((item) => {
    const extra = item as Extra;
    const url = safeUrl(item.link);
    if (!url || !item.title) return [];
    // This feed swaps its fields: the employment type is usually in job_category.
    const type = [extra.type, extra.category].find((t) => t && /time|contract|freelance/i.test(t));
    return [{
      title: cleanFeedText(item.title), company: cleanFeedText(extra.company || "Unknown company"), location: remoteIn(extra.place), url, source: "Jobspresso",
      description: describe(type, cleanFeedText(extra["content:encoded"] || extra.description || "")), salaryOrRate: null, postedAt: new Date(item.isoDate ?? ""),
    }];
  });
}

/** Contract and part-time roles open to people in India, one search per skill area. */
const HIMALAYAS_SEARCHES = [
  ["Contractor", "react"], ["Contractor", "node"], ["Contractor", "ai automation"], ["Contractor", "freelance developer"], ["Contractor", "seo"],
  ["Part Time", "developer"], ["Part Time", "marketing"],
] as const;

async function himalayas(): Promise<RawJob[]> {
  type Row = { title?: string; companyName?: string; employmentType?: string; minSalary?: number | null; maxSalary?: number | null; currency?: string; salaryPeriod?: string; locationRestrictions?: string[]; description?: string; pubDate?: number; applicationLink?: string };
  const pages = await inBatches([...HIMALAYAS_SEARCHES], 1, 3, async ([search]) => {
    const query = new URLSearchParams({ employment_type: search![0], q: search![1], country: "IN", sort: "recent", languages: "en", ai_training: "hide" });
    return (await fetchJson<{ jobs: Row[] }>(`https://himalayas.app/jobs/api/search?${query}`)).jobs;
  });
  return pages.flat().flatMap((r) => {
    // Their terms ask for the supplied link to be used unchanged.
    if (!safeUrl(r.applicationLink) || !r.title) return [];
    const places = r.locationRestrictions ?? [];
    return [{
      title: cleanFeedText(r.title), company: cleanFeedText(r.companyName || "Unknown company"), url: r.applicationLink!, source: "Himalayas",
      location: !places.length || places.length > 100 ? "Remote (Worldwide)" : places.includes("India") ? "Remote (India)" : remoteIn(places.join(", ")),
      description: describe(r.employmentType, stripHtml(r.description ?? "")),
      salaryOrRate: r.minSalary && r.maxSalary ? `${r.currency ?? "USD"} ${r.minSalary.toLocaleString("en-US")} - ${r.maxSalary.toLocaleString("en-US")}${r.salaryPeriod ? ` ${r.salaryPeriod}` : ""}` : null,
      postedAt: new Date((r.pubDate ?? NaN) * 1000),
    }];
  });
}

const REDDIT_SKILLS = /\b(node(\.?js)?|react|next\.?js|javascript|typescript|full[- ]?stack|web (app|developer)|ai|llms?|agents?|automat\w+|n8n|zapier|twilio|e-?mail|smtp|seo|marketing)\b/i;

export type RedditListing = { data: { children: { data: { title?: string; selftext?: string; permalink?: string; author?: string; created_utc?: number } }[] } };

/**
 * r/forhire and r/freelance_forhire mix [Hiring] and [For Hire] posts, so the tag is required there.
 * r/hiring only allows job offers, so every post counts unless it is tagged as someone looking for work.
 */
export function parseReddit(listing: RedditListing, requireHiringTag = true): RawJob[] {
  return listing.data.children.flatMap(({ data: post }) => {
    const title = cleanFeedText(post.title ?? "");
    const body = cleanFeedText(post.selftext ?? "");
    const offer = requireHiringTag ? /\[\s*hiring\s*\]/i.test(title) : !/\[\s*for\s*hire\s*\]/i.test(title);
    if (!post.permalink || !offer || !REDDIT_SKILLS.test(`${title}\n${body}`)) return [];
    const role = title.replace(/\[[^\]]*\]/g, "").replace(/^[\s:|-]+/, "").trim() || "Open project";
    const stated = detectRoleType(title, body);
    return [{
      title: truncate(role, 300), company: `u/${post.author ?? "unknown"}`, location: /\bremote\b/i.test(`${title} ${body}`) ? "Remote" : "See post",
      url: `https://www.reddit.com${post.permalink}`, source: "Reddit",
      // These communities are for freelance work, so that is the default unless the post says otherwise.
      description: describe(stated === "FULL_TIME" && !/\bfull[- ]?time\b/i.test(`${title} ${body}`) ? "Freelance" : stated, body),
      salaryOrRate: /[$€£₹]\s?\d[\d,.]*k?(\s?[-–]\s?[$€£₹]?\d[\d,.]*k?)?(\s?(\/|per )\s?(hr|hour|week|month|project|article))?/i.exec(`${title} ${body}`)?.[0] ?? null,
      postedAt: new Date((post.created_utc ?? NaN) * 1000),
    }];
  });
}

const REDDIT_COMMUNITIES = ["forhire", "freelance_forhire", "hiring"] as const;

/** Reddit blocks anonymous readers (HTTP 403), so this uses its official API with your own free app credentials. */
async function reddit(): Promise<RawJob[]> {
  const { REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET } = process.env;
  const agent = { "user-agent": "web:tech-radar-hub:v1.0 (personal job feed reader)" };
  const { access_token } = await fetchJson<{ access_token: string }>("https://www.reddit.com/api/v1/access_token", {
    method: "POST", retry: true, body: "grant_type=client_credentials",
    headers: { ...agent, "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${REDDIT_CLIENT_ID}:${REDDIT_CLIENT_SECRET}`).toString("base64")}` },
  });
  const listings = await Promise.all(
    REDDIT_COMMUNITIES.map((sub) => fetchJson<RedditListing>(`https://oauth.reddit.com/r/${sub}/new?limit=30&raw_json=1`, { headers: { ...agent, authorization: `Bearer ${access_token}` } })),
  );
  return listings.flatMap((listing, i) => parseReddit(listing, REDDIT_COMMUNITIES[i] !== "hiring"));
}

/** Most posts start with "Company | Role | Location | ...", in any order after the company. */
export function parseHnPost(html: string) {
  const body = stripHtml(html);
  const header = body.split("\n")[0] ?? "";
  const parts = header.replace(/\*/g, "").split(/\s*[|•]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const [first, ...rest] = parts;
  const company = truncate(first!.replace(/https?:\/\/[^\s)]+/g, "").replace(/\(\s*\)/g, "").trim() || first!, 80);
  const role = rest.find((p) => /engineer|developer|full[- ]?stack|designer|scientist|manager|lead|head|founding|marketer|growth|seo|architect|devops|sre|multiple|roles|positions/i.test(p));
  const place = rest.find((p) => /remote|onsite|on-site|hybrid/i.test(p)) ?? rest.find((p) => /^[A-Z][a-z]+(,| [A-Z])/.test(p) && p !== role);
  const salary = rest.find((p) => /[$€£₹]\s?\d|\d+k\b/i.test(p));
  return {
    company, title: truncate(role ?? "Open roles", 140), location: truncate(place ?? "See post", 80),
    salaryOrRate: salary && salary !== role ? truncate(salary, 60) : null, description: truncate(body, 5000),
  };
}

async function hnWhoIsHiring(): Promise<RawJob[]> {
  const api = "https://hn.algolia.com/api/v1/search_by_date";
  const threads = await fetchJson<{ hits: { objectID: string; title: string }[] }>(`${api}?tags=story,author_whoishiring&hitsPerPage=10`);
  const thread = threads.hits.find((h) => /who is hiring/i.test(h.title));
  if (!thread) throw new Error("No hiring thread found");
  type Comment = { objectID: string; parent_id: number; comment_text?: string; created_at: string };
  const { hits } = await fetchJson<{ hits: Comment[] }>(`${api}?tags=comment,story_${thread.objectID}&hitsPerPage=1000`);
  return hits.flatMap((c) => {
    // Replies to a job post are not job posts.
    if (String(c.parent_id) !== thread.objectID || !c.comment_text) return [];
    const post = parseHnPost(c.comment_text);
    return post ? [{ ...post, url: `https://news.ycombinator.com/item?id=${c.objectID}`, source: "HN Who is Hiring", postedAt: new Date(c.created_at) }] : [];
  });
}

/** Job posts by Y Combinator startups. Stands in for Wellfound, which offers no public feed. */
async function ycStartups(): Promise<RawJob[]> {
  const { hits } = await fetchJson<{ hits: { objectID: string; title?: string; url?: string; job_text?: string; story_text?: string; created_at: string }[] }>(
    "https://hn.algolia.com/api/v1/search_by_date?tags=job&hitsPerPage=60",
  );
  return hits.flatMap((h) => {
    if (!h.title) return [];
    const m = /^(.*?\(YC [A-Z]\d{2}\)|.*?)\s+(?:is\s+)?hiring\s*(.*)$/i.exec(h.title);
    const location = /\b(?:in|–|-)\s+([A-Z][\w .,]+)$/.exec(m?.[2] ?? "")?.[1];
    return [{
      title: truncate((m?.[2] ?? "").replace(/^(an?|for)\s+/i, "") || "Open roles", 140), company: truncate(m?.[1] || h.title, 80),
      location: /remote/i.test(h.title) ? "Remote" : location ?? "See post",
      url: safeUrl(h.url) ?? `https://news.ycombinator.com/item?id=${h.objectID}`, source: "YC Startups",
      description: truncate(`${h.title}\n${stripHtml(h.job_text ?? h.story_text ?? "")}`, 5000), salaryOrRate: null, postedAt: new Date(h.created_at),
    }];
  });
}

const jobSources = (): Record<string, () => Promise<RawJob[]>> => ({
  "Remote OK": remoteOk, "We Work Remotely": weWorkRemotely, "We Work Remotely contracts": wwrContract, "HN Who is Hiring": hnWhoIsHiring, "YC Startups": ycStartups,
  Himalayas: himalayas, Jobicy: jobicy, Remotive: remotive, Jobspresso: jobspresso, Arbeitnow: arbeitnow, "Company careers": companyBoards,
  ...(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET ? { Reddit: reddit } : {}),
});

/** Keeps the best keyword matches of every role type, and one listing per company and role. */
export function shortlistJobs(jobs: RawJob[], seenUrls: Set<string>, limit = MAX_NEW_PER_RUN) {
  const seen = new Set<string>();
  const ranked = jobs
    .filter((job) => !seenUrls.has(job.url))
    .map((job) => {
      const basic = basicJobScore(job);
      return { job, roleType: basic.roleType, rank: boostForSize(basic.matchScore, basic.companySizeTag) };
    })
    .filter(({ rank }) => rank >= MIN_BASIC_SCORE)
    .sort((a, b) => b.rank - a.rank)
    .filter(({ job }) => {
      const key = `${job.company}|${job.title}`.toLowerCase();
      return !seen.has(key) && seen.add(key);
    });
  const reserved = new Set(ROLE_TYPE_KEYS.filter((t) => t !== "FULL_TIME").flatMap((t) => ranked.filter((r) => r.roleType === t).slice(0, RESERVED_PER_TYPE)));
  return [...reserved, ...ranked.filter((r) => !reserved.has(r))].slice(0, limit).map(({ job }) => job);
}

export async function ingestJobs(): Promise<IngestResult> {
  const errors: string[] = [];
  const sources = jobSources();
  const names = Object.keys(sources);
  const settled = await Promise.allSettled(Object.values(sources).map((load) => load()));
  const jobs = settled.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value;
    errors.push(`${names[i]}: ${(r.reason as Error).message}`);
    return [];
  });
  const allSourcesFailed = errors.length === names.length;

  const oldest = Date.now() - MAX_AGE_DAYS * DAY;
  const recent = jobs.filter((j) => j.postedAt.getTime() >= oldest);
  const known = await db().opportunity.findMany({ where: { url: { in: recent.map((j) => j.url) } }, select: { url: true } });
  const shortlist = shortlistJobs(recent, new Set(known.map((k) => k.url!)));

  const saved = await inBatches(shortlist, 5, 4, async (batch) => {
    const { results, error } = await scoreJobs(batch);
    if (error) errors.push(`AI: ${error}`);
    const { count } = await db().opportunity.createMany({
      data: batch.map((job, i) => ({ ...job, ...results[i]!, salaryOrRate: results[i]!.salaryOrRate ?? job.salaryOrRate })),
      skipDuplicates: true,
    });
    return count;
  });

  await rescoreBasicJobs(errors);
  return { fetched: jobs.length, saved: saved.reduce((a, b) => a + b, 0), errors, allSourcesFailed };
}

/** Rescores untouched listings that were saved without AI, for example before a key was added. */
async function rescoreBasicJobs(errors: string[]) {
  if (!process.env.LLM_API_KEY) return reclassifyBasicJobs();
  if (errors.some((e) => e.startsWith("AI:"))) return;
  const rows = await db().opportunity.findMany({ where: { aiProcessed: false, status: "NEW" }, orderBy: { matchScore: "desc" }, take: 20 });
  await inBatches(rows, 5, 4, async (batch) => {
    const { results, error } = await scoreJobs(batch);
    if (error) errors.push(`AI: ${error}`);
    await Promise.all(
      batch.flatMap((row, i) => {
        const result = results[i]!;
        return result.aiProcessed ? [db().opportunity.updateMany({ where: { id: row.id }, data: { ...result, salaryOrRate: result.salaryOrRate ?? row.salaryOrRate } })] : [];
      }),
    );
  });
}

/** Keeps the role type of untouched listings in line with the current keyword rules. */
async function reclassifyBasicJobs() {
  const rows = await db().opportunity.findMany({ where: { aiProcessed: false, status: "NEW", source: { not: SAMPLE_SOURCE } }, select: { id: true, title: true, description: true, roleType: true } });
  const changed = rows.map((r) => ({ id: r.id, was: r.roleType, roleType: detectRoleType(r.title, r.description) })).filter((r) => r.roleType !== r.was);
  await inBatches(changed, 1, 4, async ([row]) => db().opportunity.updateMany({ where: { id: row!.id }, data: { roleType: row!.roleType } }));
}
