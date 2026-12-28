import assert from "node:assert/strict";
import { test } from "node:test";
import { guessClipKind } from "@/modules/news/clips";
import { basicJobScore, boostForSize, detectCompanySize, extractContact } from "@/modules/opportunities/heuristics";
import { parseHnPost, type RawJob } from "@/integrations/jobFeeds";
import { shortlistJobs } from "@/modules/opportunities/ingestor";
import type { RawStory } from "@/integrations/newsFeeds";
import { selectStories } from "@/modules/news/ingestor";
import { inBatches } from "@/modules/shared/run";

const story = (title: string, source: string, extra: Partial<RawStory> = {}): RawStory => ({
  title, source, url: `https://x.com/${encodeURIComponent(title)}`, category: "AI_MODELS", excerpt: "", publishedAt: new Date(), ...extra,
});

test("selectStories removes repeats, prefers full text and balances sources", () => {
  const quota = { AI_MODELS: 3, DEV_TOOLS: 0, CYBERSECURITY: 0, MARKETING_SEO: 0, INDIA_TECH: 0, HYD_AP_INDIA: 0 };
  const picked = selectStories(
    [
      story("Acme ships tiny vision model", "Aggregator"),
      story("Acme ships a tiny vision model", "Acme", { excerpt: "x".repeat(80) }),
      story("Alpha database gets faster joins", "Busy"),
      story("Beta browser adds local search", "Busy"),
      story("Gamma compiler reaches stable release", "Busy"),
      story("Already saved story from yesterday", "Quiet"),
      story("Delta robotics opens new laboratory", "Quiet"),
    ],
    { urls: new Set(), titles: ["Already saved story from yesterday"] }, quota,
  );
  assert.equal(picked.length, 3);
  assert.deepEqual(new Set(picked.map((p) => p.source)), new Set(["Acme", "Busy", "Quiet"]));
});

test("a relevant job outranks an unrelated one, and small teams get a boost", () => {
  const good = basicJobScore({ title: "Founding Engineer, AI agents", location: "Remote (Worldwide)", description: "Node.js, React, LLM and webhooks." });
  const bad = basicJobScore({ title: "Regional HR Manager", location: "Beijing", description: "Payroll and hiring." });
  assert.ok(good.matchScore > 75 && bad.matchScore < 30, `${good.matchScore} vs ${bad.matchScore}`);
  const at = (location: string) => basicJobScore({ title: "Full Stack Engineer", location, description: "Node.js, React, LLM and webhooks." }).matchScore;
  assert.ok(at("Remote (India)") > at("Remote (US)") + 20 && at("Remote") > at("Onsite in Berlin") + 20);
  const titled = (title: string) => basicJobScore({ title, location: "Remote (Worldwide)", description: "Node.js, React, LLM, Python and webhooks." }).matchScore;
  // Compared at the same level: a senior title is moved down by the experience rule, whatever the specialty.
  for (const other of [".NET Developer", "Full-Stack Java Engineer", "Offensive security / red team engineer"]) assert.ok(titled(other) <= titled("Software Engineer") - 40, other);
  assert.ok(titled("Java / Node.js Developer") > 75 && titled("JavaScript Developer") > 75);
  assert.ok(boostForSize(70, "SMALL_STARTUP") > boostForSize(70, null));
  assert.equal(boostForSize(99, "SMALL_STARTUP"), 100);
  assert.equal(detectCompanySize("Glass (YC S24) is hiring"), "SMALL_STARTUP");
});

test("contacts are found in plain and disguised form", () => {
  assert.equal(extractContact("Write to jane [at] acme [dot] com today"), "jane@acme.com");
  assert.equal(extractContact("Email: hi@acme.io."), "hi@acme.io");
  assert.equal(extractContact("Twitter: @janedoe"), "@janedoe");
  assert.equal(extractContact("We use Twitter data and meet at noon"), null);
});

test("Hacker News posts are parsed, and chat replies are ignored", () => {
  const post = parseHnPost("*Acme (https:&#x2F;&#x2F;acme.com) | Senior Full-Stack Engineer | Remote (Global) | $120k-150k<p>We build things.");
  assert.equal(post?.company, "Acme");
  assert.equal(post?.title, "Senior Full-Stack Engineer");
  assert.equal(post?.location, "Remote (Global)");
  assert.equal(post?.salaryOrRate, "$120k-150k");
  assert.equal(parseHnPost("Hi, I sent my application yesterday."), null);
});

test("shortlistJobs skips known links, repeats and weak matches", () => {
  const job = (url: string, title: string): RawJob => ({ title, url, company: "Acme", location: "Remote", source: "t", description: title.includes("Node") ? "Node.js React TypeScript" : "Payroll", salaryOrRate: null, postedAt: new Date() });
  const list = shortlistJobs([job("a", "Node.js Developer"), job("b", "Node.js Developer"), job("c", "HR Manager"), job("d", "Node.js Engineer")], new Set(["d"]));
  assert.deepEqual(list.map((j) => j.url), ["a"]);
});

test("clips are sorted by keyword when AI is off", () => {
  assert.equal(guessClipKind("We're hiring a Node dev"), "OPPORTUNITY");
  assert.equal(guessClipKind("https://youtu.be/abc"), "LEARNING");
  assert.equal(guessClipKind("OpenAI released a model"), "NEWS");
});

test("inBatches keeps order and respects the concurrency limit", async () => {
  let active = 0;
  let peak = 0;
  const out = await inBatches([1, 2, 3, 4, 5], 2, 2, async (batch) => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return batch.length;
  });
  assert.deepEqual(out, [2, 2, 1]);
  assert.equal(peak, 2);
});

test("roles asking for 1 to 3 years rank first; 5+ years and senior titles are moved down or left out", async () => {
  const { experienceFit, parseExperience } = await import("@/modules/opportunities/experience");
  assert.deepEqual(parseExperience("1–3 years of experience"), { min: 1, max: 3 });
  assert.deepEqual(parseExperience("Background: 7+ years in Platform"), { min: 7, max: null });
  assert.deepEqual(parseExperience("We grew over 10 years. Requires 2 years experience."), { min: 2, max: 2 });
  assert.equal(parseExperience("Founded 20 years ago, we have experience in email"), null);

  const body = "Node.js, TypeScript, LLM agents and webhooks.";
  const score = (title: string, extra = "") => basicJobScore({ title, location: "Remote (Worldwide)", description: `${body} ${extra}` });
  const [inBand, unstated, four, five, seven, senior] = [score("Backend Engineer", "1-3 years of experience."), score("Backend Engineer"), score("Backend Engineer", "4+ years of experience."), score("Backend Engineer", "5+ years of experience required."), score("Backend Engineer", "7+ years of experience building APIs."), score("Senior Backend Engineer")];
  assert.ok(inBand.matchScore > unstated.matchScore, `${inBand.matchScore} vs ${unstated.matchScore}`);
  assert.ok(unstated.matchScore > four.matchScore && four.matchScore <= 55, String(four.matchScore));
  assert.ok(five.matchScore <= 30 && seven.matchScore <= 30, `${five.matchScore}, ${seven.matchScore}`);
  assert.ok(senior.matchScore <= 55 && senior.matchScore < unstated.matchScore, String(senior.matchScore));
  assert.match(inBand.matchReason, /inside your 1 to 3 year range/);
  assert.match(seven.matchReason, /Asks for 7\+ years of experience: well above your 1 to 3 year range/);
  // Stated years in the band beat a senior-sounding title, and "2+ years" is in the band.
  assert.ok(score("Senior Backend Engineer", "2+ years of experience.").matchScore > senior.matchScore);
  assert.equal(experienceFit("Backend Engineer", "3-5 years of experience", "FULL_TIME").exclude, false);

  // Freelance work is judged on the work, not on years.
  const gig = experienceFit("Freelance: senior Node.js developer", "Need someone with 8+ years of experience.", "FREELANCE");
  assert.deepEqual([gig.adjust, gig.cap, gig.exclude], [0, 100, false]);
  assert.equal(score("Freelance Node.js developer", "8+ years of experience preferred.").roleType, "FREELANCE");
  assert.ok(score("Freelance Node.js developer", "8+ years of experience preferred.").matchScore > 60);

  // The daily shortlist leaves out a listing that states 5 or more years, and keeps the freelance one.
  const raw = (url: string, title: string, extra: string) => ({ title, company: url, url: `https://example.com/${url}`, source: "Test", location: "Remote (Worldwide)", description: `${body} ${extra}`, salaryOrRate: null, postedAt: new Date() });
  const kept = shortlistJobs([raw("a", "Backend Engineer", "1-3 years of experience."), raw("b", "Backend Engineer II", "6+ years of experience required."), raw("c", "Freelance Node.js developer", "8+ years of experience preferred."), raw("d", "Platform Engineer", "Minimum 5 years of experience with Node.js.")], new Set()).map((j) => j.company);
  assert.deepEqual(kept.sort(), ["a", "c"]);
});
