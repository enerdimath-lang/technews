import assert from "node:assert/strict";
import { test } from "node:test";
import { TARGET_COMPANIES, TARGET_SOURCE, TARGET_TRACKS, targetById, targetIds, targetOpportunities } from "@/integrations/target-startups";
import { NOTE_LIMIT, templateNote } from "@/modules/linkedin/note";
import { templatePitch, type PitchJob } from "@/modules/opportunities/pitch";
import { PROJECT_LEADS } from "@/modules/portfolio/projects";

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

test("each track's pitch leads with its own project and is an introduction, not an application", () => {
  const email = templatePitch(job("Resend"), "Backend and data engineer. Second sentence.");
  assert.equal(email.project.key, "mobius-mailer");
  assert.match(email.lines[1]!, /Mobius Mailer.*SMTP.*IP warmup.*fail closed.*DMARC/);
  const seo = templatePitch(job("Botify"), "Summary.");
  assert.equal(seo.project.key, "seo-platform");
  assert.match(seo.lines[1]!, /56-module technical SEO automation platform.*Search Console and GA4 data pipelines.*crawl audits.*human approval/);
  const fde = templatePitch(job("Sierra"), "Summary.");
  assert.equal(fde.project.key, "quotering");
  assert.match(fde.lines[1]!, /QuoteRing.*own across systems.*ETL/);
  // A data company whose description would otherwise match the SEO project still leads with QuoteRing.
  assert.equal(templatePitch(job("Airbyte"), "Summary.").project.key, "quotering");
  for (const pitch of [email, seo, fde]) {
    assert.equal(pitch.lines.length, 4);
    assert.doesNotMatch(pitch.lines[0]!, /applying for/);
    assert.match(pitch.lines[0]!, /would like to be considered for .+ roles\.$/);
  }
  for (const lead of Object.values(PROJECT_LEADS)) assert.doesNotMatch(`${lead.pitch} ${lead.note}`, /\b(customers?|revenue|users|clients|\$)\b/i);
});

test("the LinkedIn note for a target company leads with the track's project and fits the limit", () => {
  for (const t of TARGET_COMPANIES) {
    const lead = TARGET_TRACKS[t.track].project;
    for (const name of ["", "Priya Sharma"]) {
      const note = templateNote({ name, company: t.company, role: "", context: t.domainFocus, lead });
      assert.ok(note.length <= NOTE_LIMIT, `${t.company}: ${note.length}`);
      assert.ok(note.includes(PROJECT_LEADS[lead].note), `${t.company}: ${note}`);
      assert.doesNotMatch(note, /I saw the .* role/);
    }
  }
  assert.match(templateNote({ name: "Sam", company: "Halon", role: "", context: "a scriptable MTA", lead: "mobius-mailer" }), /^Hi Sam, I follow Halon's work on a scriptable MTA\. I built Mobius Mailer on KumoMTA/);
});
