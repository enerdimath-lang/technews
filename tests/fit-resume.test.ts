import assert from "node:assert/strict";
import { test } from "node:test";
import { parseYcCompanyPage, pickOpenRole } from "@/modules/outreach/enrich";
import { keywordFit, scoreFits, stackMismatch } from "@/modules/outreach/fit";
import { fitTone } from "@/modules/outreach/fit.shared";
import { firstEmailPortfolioLine } from "@/modules/outreach/service";
import { detectFocus, FOCUS, FOCUS_KEYS, parseFocus, portfolioUrl, publicPageEnabled } from "@/modules/portfolio/focus";
import { DEFAULT_MASTER_PROFILE, masterProfileSchema, parseMasterProfile, type MasterProfile } from "@/modules/portfolio/masterProfile";
import { PROJECTS } from "@/modules/portfolio/projects";
import { highlight, matchKeywords, tailorResume } from "@/modules/portfolio/resume";

const startup = "startup_fulltime" as const;

// ---------- Role-fit scoring ----------

test("a role built on the profile's skills scores high, and the reason names them", () => {
  const fit = keywordFit({ roleTitle: "Forward Deployed Engineer", description: "You will build LLM agents and API integrations in Node.js and TypeScript. 1-3 years of experience.", targetTrack: startup })!;
  assert.ok(fit.fitScore >= 80, String(fit.fitScore));
  assert.equal(fitTone(fit.fitScore), "high");
  assert.match(fit.fitReason, /^Matches .*Forward Deployed Engineer/);
  assert.equal(fit.fitReason.split(/[.!?]\s/).length, 1, "one sentence");
});

test("years of a stack outside the profile are flagged and cap the score, even next to matching skills", () => {
  const fit = keywordFit({ roleTitle: "Full-Stack Engineer", description: "Node.js, React and PostgreSQL. 6+ years C++ required. LLM agents a plus.", targetTrack: startup })!;
  assert.ok(fit.fitScore <= 45, String(fit.fitScore));
  assert.match(fit.fitReason, /mismatch: asks for 6\+ years of C\+\+/);
  assert.equal(stackMismatch("Requires 5 years of professional Java experience"), "5+ years of Java");
  assert.equal(stackMismatch("Rust: 4+ yrs"), "4+ years of Rust");
  assert.equal(stackMismatch("3+ years of JavaScript and TypeScript"), null, "JavaScript is not Java");
  assert.equal(stackMismatch("We use Go and Rust for some services."), null, "naming a language is not asking for years of it");
});

test("too many years, a senior title, or another specialty pull the score down and say why", () => {
  const senior = keywordFit({ roleTitle: "AI Engineer", description: "LLM workflows in TypeScript. 7+ years of experience required.", targetTrack: startup })!;
  assert.ok(senior.fitScore <= 30);
  assert.match(senior.fitReason, /asks for 7\+ years of experience/);
  const other = keywordFit({ roleTitle: "Senior iOS Engineer", description: "Swift and UIKit.", targetTrack: startup })!;
  assert.ok(other.fitScore <= 45);
  assert.match(other.fitReason, /different specialty/);
  assert.equal(fitTone(other.fitScore), "low");
  // An agency is pitched for overflow work, so a listing's years do not apply.
  assert.ok(keywordFit({ roleTitle: "", description: "SEO and email agency. Our team has 10+ years of experience with HubSpot.", targetTrack: "agency_whitelabel" })!.fitScore > 30);
});

test("with nothing to read there is no score, and scores stay between 0 and 100", async () => {
  assert.equal(keywordFit({ roleTitle: " ", description: null, targetTrack: startup }), null);
  assert.equal(fitTone(null), "none");
  assert.equal(fitTone(60), "medium");
  const everything = keywordFit({ roleTitle: "Forward Deployed AI Engineer", description: "Node.js TypeScript React Next.js Python SQL PostgreSQL ETL Snowflake webhooks SEO deliverability full-stack automated reporting", targetTrack: startup })!;
  assert.ok(everything.fitScore <= 100 && everything.fitScore >= 0);
  // Without an AI key the batch scorer gives the keyword result, in the same order.
  const saved = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  try {
    const batch = await scoreFits([{ roleTitle: "", description: null, targetTrack: startup }, { roleTitle: "AI Engineer", description: "LLM agents", targetTrack: startup }]);
    assert.equal(batch[0], null);
    assert.deepEqual(batch[1], keywordFit({ roleTitle: "AI Engineer", description: "LLM agents", targetTrack: startup }));
  } finally {
    if (saved !== undefined) process.env.LLM_API_KEY = saved;
  }
});

test("the YC page supplies the company's description and the picked role's requirements", () => {
  const page = `<div data-page="${JSON.stringify({ props: { company: { name: "Acme", one_liner: "AI agents for clinics", long_description: "We build LLM workflows.", founders: [] }, jobPostings: [{ title: "Founding Engineer", location: "Remote", visa: "", role: "eng", minExperience: "6+ years", skills: ["Node.js", "React"] }] } }).replace(/"/g, "&quot;")}"></div>`;
  const yc = parseYcCompanyPage(page)!;
  assert.equal(yc.about, "AI agents for clinics\nWe build LLM workflows.");
  assert.deepEqual(pickOpenRole(yc.jobs)!.job.skills, ["Node.js", "React"]);
  assert.equal(yc.jobs[0]!.minExperience, "6+ years");
});

// ---------- Portfolio focus ----------

test("a role's title picks the focus; a vague one falls back to full-stack", () => {
  assert.equal(detectFocus("Forward Deployed Engineer"), "fde");
  assert.equal(detectFocus("Solutions Engineer, AI"), "fde", "the first signal in the title wins");
  assert.equal(detectFocus("AI Automation Engineer"), "ai");
  assert.equal(detectFocus("Growth Engineer (SEO)"), "seo");
  assert.equal(detectFocus("Email Deliverability Engineer"), "email");
  assert.equal(detectFocus("Software Engineer", "We use AI a little."), "fullstack");
  assert.equal(detectFocus("", "LLM agents and RAG pipelines for support teams."), "ai");
  assert.equal(detectFocus("", ""), "fullstack");
});

test("?focus= accepts only the known views, and every view leads with a real project", () => {
  assert.equal(parseFocus("FDE "), "fde");
  assert.equal(parseFocus("email"), "email");
  for (const bad of ["", "hacker", undefined, null, ["fde"]]) assert.equal(parseFocus(bad as string), null);
  const keys = PROJECTS.map((p) => p.key);
  for (const key of FOCUS_KEYS) {
    assert.deepEqual([...FOCUS[key].projects].sort(), [...keys].sort(), key);
    assert.doesNotMatch(`${FOCUS[key].headline} ${FOCUS[key].intro}`, /\b(clients?|customers who|revenue|\d+\s*years|award)\b/i, `${key} claims something the repositories cannot show`);
  }
});

test("the portfolio link is only built from a real public address, and only then goes under the first email", () => {
  assert.equal(portfolioUrl("fde", "https://me.dev/p"), "https://me.dev/p?focus=fde");
  assert.equal(portfolioUrl("seo", "https://me.dev/work?ref=x#top"), "https://me.dev/work?ref=x&focus=seo");
  for (const bad of [undefined, "", "not a url", "javascript:alert(1)"]) assert.equal(portfolioUrl("fde", bad), null, String(bad));
  assert.equal(publicPageEnabled("https://me.dev/p"), true);
  assert.equal(publicPageEnabled("https://me.dev/p/"), true);
  assert.equal(publicPageEnabled("https://my-own-site.com/portfolio"), false);
  assert.equal(publicPageEnabled(""), false);
  assert.equal(firstEmailPortfolioLine({ roleTitle: "Email Deliverability Engineer", jobDescription: null }, "https://me.dev/p"), "\n\nMy work: https://me.dev/p?focus=email");
  assert.equal(firstEmailPortfolioLine({ roleTitle: "AI Engineer", jobDescription: null }, ""), "");
});

// ---------- Tailored resume ----------

const profile: MasterProfile = masterProfileSchema.parse({
  ...DEFAULT_MASTER_PROFILE,
  name: "Test Person",
  experience: [{ title: "Engineer", company: "Somewhere", period: "2024 to now", bullets: ["Ran weekly reports.", "Built SMTP monitoring for KumoMTA.", "Wrote onboarding docs.", "Fixed a React form."] }],
});
const allLines = (p: MasterProfile) => new Set([...p.projects.flatMap((x) => x.bullets), ...p.experience.flatMap((x) => x.bullets), ...p.skills.flatMap((s) => s.items), p.summary]);

test("a tailored resume only reorders: every line is in the master profile, word for word", () => {
  const job = { companyName: "Acme", roleTitle: "Email Infrastructure Engineer", jobDescription: "Own deliverability on KumoMTA: SMTP, DKIM and DMARC. Kubernetes, Terraform and 10 years of Erlang are a plus." };
  const resume = tailorResume(profile, job);
  const known = allLines(profile);
  for (const line of [...resume.projects.flatMap((p) => p.bullets), ...resume.experience.flatMap((e) => e.bullets), ...resume.skills.flatMap((s) => s.items), resume.summary]) assert.ok(known.has(line), `invented line: ${line}`);
  assert.equal(resume.focus, "email");
  assert.equal(resume.headline, "Email Infrastructure Engineer");
  assert.equal(resume.projects[0]!.name, "Mobius Mailer");
  assert.equal(resume.skills[0]!.group, "Email infrastructure");
  assert.equal(resume.experience[0]!.bullets[0], "Built SMTP monitoring for KumoMTA.", "the matching bullet moves to the top");
  // One page: nothing grows past the limits.
  assert.ok(resume.projects.length <= 4 && resume.projects.every((p) => p.bullets.length <= 3) && resume.experience[0]!.bullets.length <= 3);
});

test("only keywords the profile really contains are highlighted, however often the listing repeats others", () => {
  const job = { roleTitle: "Platform Engineer", jobDescription: "Kubernetes, Kubernetes, Terraform, Erlang. Also PostgreSQL, webhooks and node.js." };
  const keywords = matchKeywords(profile, job);
  assert.ok(keywords.some((k) => k.toLowerCase() === "postgresql") && keywords.some((k) => k.toLowerCase() === "node.js"));
  for (const absent of ["kubernetes", "terraform", "erlang"]) assert.ok(!keywords.some((k) => k.toLowerCase() === absent), absent);
  assert.deepEqual(matchKeywords(profile, { roleTitle: "", jobDescription: null }), []);
  const parts = highlight("Built on Node.js and PostgreSQL, not NodeXjs.", ["Node.js", "PostgreSQL"]);
  assert.deepEqual(parts.filter((p) => p.hit).map((p) => p.text), ["Node.js", "PostgreSQL"]);
  assert.equal(parts.map((p) => p.text).join(""), "Built on Node.js and PostgreSQL, not NodeXjs.", "highlighting never changes the words");
});

test("a different role gets a different order from the same facts", () => {
  const seo = tailorResume(profile, { companyName: "Acme", roleTitle: "SEO Growth Engineer", jobDescription: "Search Console, GA4 and crawl audits for Shopify stores." });
  assert.equal(seo.projects[0]!.name, "SEO Automation Platform");
  assert.equal(seo.headline, FOCUS.seo.resumeTitle);
  const plain = tailorResume(profile, { companyName: "Acme", roleTitle: "", jobDescription: null });
  assert.equal(plain.focus, "fullstack");
  assert.deepEqual(plain.keywords, []);
  assert.equal(tailorResume({ ...profile, headline: "My own title" }, { companyName: "Acme", roleTitle: "AI Engineer", jobDescription: null }).headline, "My own title");
});

test("the starting master profile is valid and holds no employer, customer or number it cannot show", () => {
  assert.deepEqual(parseMasterProfile(DEFAULT_MASTER_PROFILE), DEFAULT_MASTER_PROFILE);
  assert.deepEqual(DEFAULT_MASTER_PROFILE.experience, [], "experience is yours to add");
  assert.equal(DEFAULT_MASTER_PROFILE.name, "");
  assert.ok(DEFAULT_MASTER_PROFILE.projects.some((p) => p.name === "n8n Job Copilot"));
  assert.equal(parseMasterProfile({ projects: "not a list" }), null);
  assert.equal(parseMasterProfile({ name: "A", links: [{ label: "x", url: "javascript:alert(1)" }] })?.links.length ?? 0, 0);
});
