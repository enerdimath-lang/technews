import { Resolver } from "node:dns/promises";
import { fetchPublicHtml, metaContent } from "@/integrations/http";

/**
 * A quick look at a company's domain: two DNS questions and one homepage request.
 * No browser is started, so twenty of these cost a few megabytes and a few seconds.
 * "unknown" means the check could not be made, and an unknown is never reported as a problem.
 */
export type AuditFacts = {
  dmarc: "missing" | "none" | "enforced" | "unknown";
  spf: "missing" | "present" | "unknown";
  page: { hasDescription: boolean; hasViewport: boolean; noindex: boolean; ms: number } | null;
};

/** Homepage HTML slower than this is worth mentioning. */
const SLOW_MS = 3000;

/**
 * The single most useful finding, as one plain sentence for the pitch, or null when the site
 * looks fine. Each one says only what the record shows: p=none is monitoring mode, not proof that
 * forged mail is delivered. Ordered by how much the founder would care: search visibility, then email
 * spoofing, then spam placement, then polish.
 */
export function pickInsight(domain: string, facts: AuditFacts): string | null {
  if (facts.page?.noindex) return `the ${domain} homepage has a "noindex" tag, so Google is told to skip it.`;
  if (facts.dmarc === "missing") return `${domain} has no DMARC record, so receivers get no policy for mail that fails SPF or DKIM.`;
  if (facts.spf === "missing") return `${domain} has no SPF record, so receivers cannot check which servers may send its mail.`;
  if (facts.dmarc === "none") return `${domain}'s DMARC policy is p=none: monitoring only, with no request to reject unauthenticated mail.`;
  if (facts.page && !facts.page.hasDescription) return `the ${domain} homepage has no meta description, so Google writes its own search snippet.`;
  if (facts.page && !facts.page.hasViewport) return `the ${domain} homepage has no mobile viewport tag, so it can look zoomed out on phones.`;
  if (facts.page && facts.page.ms >= SLOW_MS) return `the ${domain} homepage took about ${Math.round(facts.page.ms / 1000)} seconds to answer when I checked.`;
  return null;
}

type Dns = { txt(name: string): Promise<string[]>; hasMx(name: string): Promise<boolean> };
type Deps = { dns: Dns; fetchHtml: (url: string) => Promise<{ html: string; ms: number } | null> };

const NO_RECORD = new Set(["ENODATA", "ENOTFOUND"]);
const code = (error: unknown) => (error as { code?: string }).code ?? "";

function systemDns(): Dns {
  const resolver = new Resolver({ timeout: 2500, tries: 2 });
  return {
    txt: async (name) => (await resolver.resolveTxt(name)).map((chunks) => chunks.join("")),
    hasMx: async (name) => (await resolver.resolveMx(name)).some((mx) => mx.exchange && mx.exchange !== "."),
  };
}

export function readPage(html: string, ms: number): NonNullable<AuditFacts["page"]> {
  return {
    hasDescription: metaContent(html, "description").length > 0,
    hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    noindex: /noindex/i.test(/<meta[^>]+name=["']robots["'][^>]*>/i.exec(html)?.[0] ?? ""),
    ms,
  };
}

export async function gatherFacts(domain: string, deps: Deps): Promise<AuditFacts> {
  const facts: AuditFacts = { dmarc: "unknown", spf: "unknown", page: null };
  const [rootTxt, dmarcTxt, mx, page] = await Promise.allSettled([deps.dns.txt(domain), deps.dns.txt(`_dmarc.${domain}`), deps.dns.hasMx(domain), deps.fetchHtml(`https://${domain}/`)]);
  // A domain that does not exist at all says nothing about its email setup.
  const exists = rootTxt.status === "fulfilled" || code(rootTxt.reason) === "ENODATA" || (mx.status === "fulfilled" && mx.value);
  // Email findings only matter for a domain that receives mail.
  const usesEmail = mx.status === "fulfilled" && mx.value;
  if (exists && usesEmail) {
    if (rootTxt.status === "fulfilled") facts.spf = rootTxt.value.some((t) => /^v=spf1\b/i.test(t.trim())) ? "present" : "missing";
    else if (code(rootTxt.reason) === "ENODATA") facts.spf = "missing";
    if (dmarcTxt.status === "fulfilled") {
      const record = dmarcTxt.value.find((t) => /^v=DMARC1\b/i.test(t.trim()));
      facts.dmarc = !record ? "missing" : /\bp\s*=\s*none\b/i.test(record) ? "none" : "enforced";
    } else if (NO_RECORD.has(code(dmarcTxt.reason))) facts.dmarc = "missing";
  }
  if (page.status === "fulfilled" && page.value) facts.page = readPage(page.value.html, page.value.ms);
  return facts;
}

/** One sentence about the company's site for the pitch, or null. Never throws: a failed audit simply means no tip. */
export async function auditSite(domain: string, deps: Deps = { dns: systemDns(), fetchHtml: (url) => fetchPublicHtml(url, 7000) }): Promise<string | null> {
  try {
    return pickInsight(domain, await gatherFacts(domain, deps));
  } catch {
    return null;
  }
}
