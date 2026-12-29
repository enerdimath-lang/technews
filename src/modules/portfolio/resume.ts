import { detectFocus, FOCUS, type FocusKey } from "@/modules/portfolio/focus";
import type { MasterProfile } from "@/modules/portfolio/masterProfile";
import { SKILL_GROUPS } from "@/modules/shared/profile";

/**
 * Builds a one-page resume for one role from the master profile. It only ever reorders,
 * trims and highlights: every line on the resume is a line from the profile, word for word.
 * No AI writes any of it, so it cannot add experience that is not there.
 */
export type ResumeJob = { roleTitle: string; jobDescription: string | null; companyName: string };

export type TailoredResume = {
  focus: FocusKey;
  name: string;
  headline: string;
  contact: string[];
  links: MasterProfile["links"];
  summary: string;
  /** Words the listing asks for that the profile also contains. These are shown in bold. */
  keywords: string[];
  skills: MasterProfile["skills"];
  projects: MasterProfile["projects"];
  experience: MasterProfile["experience"];
  education: MasterProfile["education"];
};

/** What still fits on one A4 page at a readable size. */
const LIMITS = { projects: 4, projectBullets: 3, experience: 3, experienceBullets: 3, skillGroups: 6, skillItems: 9, keywords: 30 } as const;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wholeWord = (term: string, flags = "i") => new RegExp(`(?<![a-z0-9])${escapeRegex(term)}(?![a-z0-9])`, flags);

/** Everything the profile says, as one text, for checking that a keyword is really in it. */
const profileText = (p: MasterProfile) =>
  [p.summary, ...p.skills.flatMap((s) => [s.group, ...s.items]), ...p.projects.flatMap((x) => [x.name, x.tagline, ...x.stack, ...x.bullets]), ...p.experience.flatMap((x) => [x.title, x.company, ...x.bullets])].join("\n");

/**
 * The keywords worth highlighting: terms the listing uses that the profile also contains.
 * A term the profile does not have is never returned, however often the listing repeats it.
 */
export function matchKeywords(profile: MasterProfile, job: Pick<ResumeJob, "roleTitle" | "jobDescription">): string[] {
  const listing = `${job.roleTitle}\n${job.jobDescription ?? ""}`;
  if (!listing.trim()) return [];
  const own = profileText(profile);
  const candidates = [
    ...profile.skills.flatMap((s) => s.items),
    ...profile.projects.flatMap((p) => p.stack),
    // The listing's own spelling of a skill ("webhooks", "Node.js"), kept only if the profile uses the same words.
    ...SKILL_GROUPS.flatMap((g) => listing.match(new RegExp(g.pattern.source, "gi")) ?? []),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const term = raw.trim();
    const key = term.toLowerCase();
    if (term.length < 2 || seen.has(key)) continue;
    seen.add(key);
    if (wholeWord(term).test(listing) && wholeWord(term).test(own)) out.push(term);
  }
  // Longest first, so "Next.js" is marked before "JS" could be.
  return out.sort((a, b) => b.length - a.length).slice(0, LIMITS.keywords);
}

/** Splits a line into plain and highlighted parts. The text itself is never changed. */
export function highlight(text: string, keywords: string[]): { text: string; hit: boolean }[] {
  if (!keywords.length) return [{ text, hit: false }];
  const pattern = new RegExp(`(?<![a-z0-9])(?:${keywords.map(escapeRegex).join("|")})(?![a-z0-9])`, "gi");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), hit: false });
    parts.push({ text: match[0], hit: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}

/** Most relevant first. Equal scores keep the order they have in the profile. */
function byRelevance<T>(items: T[], score: (item: T) => number): T[] {
  return items.map((item, index) => ({ item, index, score: score(item) })).sort((a, b) => b.score - a.score || a.index - b.index).map((x) => x.item);
}

export function tailorResume(profile: MasterProfile, job: ResumeJob): TailoredResume {
  const focus = detectFocus(job.roleTitle, job.jobDescription ?? "");
  const keywords = matchKeywords(profile, job);
  const tests = keywords.map((k) => wholeWord(k));
  const hits = (...texts: string[]) => { const text = texts.join("\n"); return tests.filter((t) => t.test(text)).length; };
  // The projects that belong to this focus break ties, so a role with no description still gets a sensible order.
  const focusNames = FOCUS[focus].projects.map((key, i) => ({ key, bonus: (FOCUS[focus].projects.length - i) / 10 }));
  const focusBonus = (name: string) => focusNames.find((f) => name.toLowerCase().replace(/[^a-z]/g, "").includes(f.key.replace(/-platform|[^a-z]/g, "")))?.bonus ?? 0;

  return {
    focus,
    name: profile.name,
    headline: profile.headline || FOCUS[focus].resumeTitle,
    contact: [profile.location, profile.email, profile.phone].filter(Boolean),
    links: profile.links,
    summary: profile.summary,
    keywords,
    skills: byRelevance(profile.skills, (s) => hits(s.group, ...s.items)).slice(0, LIMITS.skillGroups)
      .map((s) => ({ group: s.group, items: byRelevance(s.items, (item) => hits(item)).slice(0, LIMITS.skillItems) })),
    projects: byRelevance(profile.projects, (p) => hits(p.name, p.tagline, ...p.stack, ...p.bullets) + focusBonus(p.name)).slice(0, LIMITS.projects)
      .map((p) => ({ ...p, bullets: byRelevance(p.bullets, (b) => hits(b)).slice(0, LIMITS.projectBullets) })),
    experience: profile.experience.slice(0, LIMITS.experience).map((e) => ({ ...e, bullets: byRelevance(e.bullets, (b) => hits(b)).slice(0, LIMITS.experienceBullets) })),
    education: profile.education,
  };
}
