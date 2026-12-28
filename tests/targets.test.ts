import assert from "node:assert/strict";
import { test } from "node:test";
import { TARGET_COMPANIES, TARGET_SOURCE, TARGET_TRACKS, targetById, targetIds, targetOpportunities } from "@/integrations/target-startups";
import { NOTE_LIMIT, templateNote } from "@/modules/linkedin/note";
import { templatePitch, type PitchJob } from "@/modules/opportunities/pitch";
import { PROJECT_LEADS } from "@/modules/portfolio/projects";
import { longSentences, soundsStiff } from "@/modules/shared/tone";

test("the directory has 60 companies in three tracks, with no invented contact details", () => {
  assert.equal(TARGET_COMPANIES.length, 60);
  assert.deepEqual([targetIds("fde").length, targetIds("email").length, targetIds("seo").length, targetIds().length], [25, 20, 15, 60]);
  for (const t of TARGET_COMPANIES) {
    assert.ok(t.company && t.region && t.domainFocus && t.targetRoles.length >= 2, t.company);
    assert.ok(t.careersUrl.startsWith("https://"), t.company);
    assert.ok(Number.isInteger(t.fitScore) && t.fitScore >= 82 && t.fitScore <= 98, `${t.company}: ${t.fitScore}`);
    // An address is only ever added after it is confirmed on the company's own site.
    assert.equal(t.contactEmail, null, t.company);
  }
});

test("seeding the directory twice cannot duplicate a company", () => {
  const rows = targetOpportunities();
  assert.equal(new Set(rows.map((r) => r.id)).size, 60);
  assert.equal(new Set(rows.map((r) => r.url)).size, 60);
  assert.equal(new Set(TARGET_COMPANIES.map((t) => t.company.toLowerCase())).size, 60);
  assert.deepEqual(targetOpportunities().map((r) => r.id), rows.map((r) => r.id));
  for (const r of rows) assert.ok(r.source === TARGET_SOURCE && r.aiProcessed === true && /^target-[a-z0-9-]+$/.test(r.id!), r.id);
  assert.equal(targetById("target-kumomta-kumocorp")?.track, "email");
  assert.deepEqual([targetById("target-nope"), targetById(null)], [null, null]);
});

const job = (company: string): PitchJob => {
  const target = TARGET_COMPANIES.find((t) => t.company === company)!;
  return { title: target.targetRoles.join(" / "), company, description: "", skillsMatched: [TARGET_TRACKS[target.track].label], roleType: "FULL_TIME", source: TARGET_SOURCE, target };
};

test("each track's pitch leads with its own project, in a human voice, and is a hello, not an application", () => {
  const email = templatePitch(job("Resend"));
  assert.equal(email.project.key, "mobius-mailer");
  assert.deepEqual(email.lines, [
    "Hi Resend team, came across your work on an email API for developers.",
    "I have 2+ years of hands-on experience building this kind of system.",
    "I built Mobius Mailer, an email platform on KumoMTA. It handles SMTP sending, IP warmup, fail-closed suppression and DNS/DMARC checks.",
    "I'm available immediately in January. Happy to share the GitHub repo if you're hiring.",
  ]);
  const seo = templatePitch(job("Botify"));
  assert.equal(seo.project.key, "seo-platform");
  assert.match(seo.lines[2]!, /SEO Automation Platform with 56 modules\. It runs GSC\/GA4 pipelines, crawl audits and human-in-the-loop approvals\./);
  // No public repository for the SEO platform, so it offers a chat instead of a repo.
  assert.match(seo.lines[3]!, /Open to a quick 10-min chat this week\?$/);
  const fde = templatePitch(job("Sierra"));
  assert.equal(fde.project.key, "quotering");
  assert.match(fde.lines[2]!, /I built QuoteRing end to end\. I own its APIs, webhooks and ETL across 7 vendors/);
  // A data company whose description would otherwise match the SEO project still leads with QuoteRing.
  assert.equal(templatePitch(job("Airbyte")).project.key, "quotering");
  for (const t of TARGET_COMPANIES) {
    const text = templatePitch(job(t.company)).lines.join("\n");
    assert.equal(soundsStiff(text), false, text);
    assert.doesNotMatch(text, /applying for|\brole\b/, t.company);
    assert.match(text, /2\+ years of hands-on experience/);
    assert.match(text, /I'm available immediately in January\./);
    // Every sentence after the opener is short; the opener carries the company's own focus.
    assert.deepEqual(longSentences(text.split("\n").slice(1).join("\n")), [], t.company);
    assert.deepEqual(longSentences(text.split("\n")[0]!, 18), [], t.company);
  }
});

test("the LinkedIn note for a target company leads with the track's project, sounds human and fits the limit", () => {
  for (const t of TARGET_COMPANIES) {
    const lead = TARGET_TRACKS[t.track].project;
    for (const name of ["", "Priya Sharma"]) {
      const note = templateNote({ name, company: t.company, role: "", context: t.domainFocus, lead });
      assert.ok(note.length <= NOTE_LIMIT, `${t.company}: ${note.length}`);
      assert.ok(note.includes(`I have 2+ years hands-on and ${PROJECT_LEADS[lead].note}.`), `${t.company}: ${note}`);
      assert.equal(soundsStiff(note), false, note);
      assert.doesNotMatch(note, /\brole\b/);
      assert.match(note, /(Open to a quick 10-min chat this week\?|Happy to share the GitHub repo if you're hiring\.)$/);
    }
  }
  assert.equal(
    templateNote({ name: "Sam", company: "Halon", role: "", context: "a scriptable MTA", lead: "mobius-mailer" }),
    "Hi Sam, came across Halon's work on a scriptable MTA. I have 2+ years hands-on and built Mobius Mailer on KumoMTA (warmup, suppression, DMARC). I'm available immediately in January. Happy to share the GitHub repo if you're hiring.",
  );
});

test("lookup links use the company's own domain and never a job board's", async () => {
  const { companyDomain, lookupLinks } = await import("@/modules/opportunities/lookup");
  assert.deepEqual(
    ["https://resend.com/careers", "https://www.screamingfrog.co.uk/careers/", "https://careers.semrush.com/", "https://airbyte.com/company/careers", "https://www.botify.com/careers"].map(companyDomain),
    ["resend.com", "screamingfrog.co.uk", "semrush.com", "airbyte.com", "botify.com"],
  );
  // A listing on a job board says nothing about the employer's domain, so no email or website link is offered.
  for (const url of ["https://boards.greenhouse.io/acme/jobs/1", "https://jobs.lever.co/acme/1", "https://jobs.ashbyhq.com/dust", "https://www.linkedin.com/jobs/view/1", "https://remotive.com/remote-jobs/1", "https://www.reddit.com/r/forhire/1", "mailto:a@b.com", "not a url", null]) assert.equal(companyDomain(url), null, String(url));
  const board = lookupLinks("Acme (YC S24)", "https://boards.greenhouse.io/acme/jobs/1");
  assert.deepEqual([board.hunter, board.website], [null, null]);
  assert.equal(board.linkedin, "https://www.linkedin.com/search/results/people/?keywords=Acme%20engineering%20manager%20OR%20recruiter");
  assert.deepEqual(lookupLinks("Resend", "https://resend.com/careers"), { domain: "resend.com", hunter: "https://hunter.io/search/resend.com", website: "https://resend.com", linkedin: "https://www.linkedin.com/search/results/people/?keywords=Resend%20engineering%20manager%20OR%20recruiter" });
  // Every target company has its own domain, including the ones whose careers page is hosted elsewhere.
  for (const t of TARGET_COMPANIES) assert.match(t.domain, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/, t.company);
  const domainOf = (company: string) => TARGET_COMPANIES.find((t) => t.company === company)!.domain;
  assert.deepEqual(["Dust", "Composio", "Postmark (ActiveCampaign)", "SendGrid (Twilio)", "Screaming Frog"].map(domainOf), ["dust.tt", "composio.dev", "postmarkapp.com", "sendgrid.com", "screamingfrog.co.uk"]);
});
