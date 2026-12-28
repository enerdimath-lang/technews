import assert from "node:assert/strict";
import { test } from "node:test";
import { FDE_PROMPTS, promptsFor, SPOKEN_PROMPTS } from "@/modules/growth/prompts";
import { QUESTION_BANK } from "@/modules/growth/questions";
import { ROADMAP_ITEMS } from "@/modules/growth/roadmap";
import { basicTalkingPoint } from "@/modules/news/heuristics";
import { followUpMessage, isFollowUpDue } from "@/modules/opportunities/followup";
import { basicJobScore } from "@/modules/opportunities/heuristics";
import { parseReddit } from "@/integrations/jobFeeds";
import { templatePitch, type PitchJob } from "@/modules/opportunities/pitch";
import { pickProject, PROJECT_LEADS, PROJECTS } from "@/modules/portfolio/projects";
import { longSentences, soundsStiff } from "@/modules/shared/tone";
import { CATEGORY_KEYS, TRACKS } from "@/modules/shared/constants";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";
import { dayStreak, weekOf } from "@/modules/shared/dates";
import { toCsv } from "@/modules/shared/export";

const DAY = 86_400_000;

test("a follow-up is due three days after applying, and only while the status is Applied", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  const sent = (days: number) => new Date(now - days * DAY);
  assert.equal(isFollowUpDue({ status: "APPLIED", appliedAt: sent(3) }, now), true);
  assert.equal(isFollowUpDue({ status: "APPLIED", appliedAt: sent(2.9) }, now), false);
  assert.equal(isFollowUpDue({ status: "APPLIED", appliedAt: null }, now), false);
  for (const status of ["NEW", "FOLLOW_UP", "INTERVIEWING", "ARCHIVED"]) assert.equal(isFollowUpDue({ status, appliedAt: sent(10) }, now), false, status);
});

test("the follow-up message is two lines and fits the kind of lead", () => {
  const job = { title: "Deliverability Engineer", company: "Acme", appliedAt: new Date("2026-12-20T06:00:00Z") };
  const applied = followUpMessage({ ...job, roleType: "FULL_TIME" });
  const pitched = followUpMessage({ ...job, roleType: "FREELANCE" });
  for (const message of [applied, pitched]) assert.equal(message.split("\n").length, 2, message);
  assert.match(applied, /^Hi Acme team, I applied for the Deliverability Engineer role on 20 Dec 2026/);
  assert.match(pitched, /^Hi, I am following up on the note I sent on 20 Dec 2026/);
});

test("each listing is pitched with the project that fits it", () => {
  assert.equal(pickProject("KumoMTA and email deliverability engineer, DKIM and bounces").key, "mobius-mailer");
  assert.equal(pickProject("Technical SEO automation: crawl audits and Search Console").key, "seo-platform");
  assert.equal(pickProject("Data Engineer building SQL ETL pipelines in Snowflake").key, "seo-platform");
  assert.equal(pickProject("Forward Deployed Engineer building AI agents in Node.js").key, "quotering");
  assert.equal(pickProject("Something unrelated").key, "quotering");
});

test("the template pitch is four short, human lines: opener, 2+ years, one project, availability and a casual ask", () => {
  const job: PitchJob = { title: "Email Infrastructure Engineer", company: "Acme", description: "Run KumoMTA and improve deliverability.", skillsMatched: ["Email Infrastructure", "Node.js"], roleType: "FULL_TIME", source: "Remotive" };
  const { project, lines } = templatePitch(job);
  assert.equal(project.key, "mobius-mailer");
  assert.deepEqual(lines, [
    "Hi Acme team, saw your Email Infrastructure Engineer role.",
    "I have 2+ years of hands-on experience with Email Infrastructure and Node.js.",
    "I built Mobius Mailer, an email platform on KumoMTA. It handles SMTP sending, IP warmup, fail-closed suppression and DNS/DMARC checks.",
    "I'm available immediately in January. Open to a quick 10-min chat this week?",
  ]);
  const dm = templatePitch({ ...job, roleType: "FREELANCE", source: "Reddit" }).lines;
  assert.equal(dm[0], 'Hi, saw your post "Email Infrastructure Engineer".');
  for (const text of [lines.join("\n"), dm.join("\n")]) {
    assert.equal(soundsStiff(text), false, text);
    assert.deepEqual(longSentences(text), [], text);
  }
  // Nothing a pitch says about a project may claim customers or money.
  for (const p of PROJECTS) assert.doesNotMatch(`${p.proof} ${PROJECT_LEADS[p.key].pitch} ${PROJECT_LEADS[p.key].note}`, /\b(customers?|revenue|users|clients|\$)\b/i, p.name);
  assert.ok(soundsStiff("I am writing because I would like to leverage my skills") && soundsStiff("Excited to connect!"));
});

test("data engineering pitches lead with the GSC/GA4 pipelines", () => {
  const job: PitchJob = { title: "Data Engineer", company: "Acme", description: "Build SQL ETL pipelines with Snowflake and GA4.", skillsMatched: ["SQL / PostgreSQL", "ETL / Data Pipelines"], roleType: "FULL_TIME", source: "LinkedIn" };
  const { project, lines } = templatePitch(job);
  assert.equal(project.key, "seo-platform");
  assert.equal(lines[1], "I have 2+ years of hands-on experience with SQL / PostgreSQL and ETL / Data Pipelines.");
  assert.match(lines[2]!, /SEO Automation Platform.*GSC\/GA4 pipelines/);
  assert.match(DEFAULT_RESUME_SUMMARY, /automated GSC\/GA4 data pipelines and Snowflake\/SQL workflows/);
});

test("the core stack scores well and unrelated roles do not", () => {
  const score = (title: string, description: string) => basicJobScore({ title, location: "Remote (Worldwide)", description }).matchScore;
  assert.ok(score("Forward Deployed Engineer", "TypeScript, Node.js, LLM agents and webhooks") >= 80);
  assert.ok(score("Data Engineer", "SQL, PostgreSQL, ETL pipelines, API data ingestion, Python, Snowflake, webhooks and automated reporting") >= 80);
  assert.ok(score("Email Deliverability Engineer", "KumoMTA, PowerMTA, DKIM and DMARC") >= 50);
  assert.ok(score("Technical SEO Automation Engineer", "technical seo, Node.js") >= 50);
  assert.ok(score("Senior Java Developer", "Spring Boot and Kafka") < 30);
  assert.deepEqual(basicJobScore({ title: "KumoMTA Engineer", location: "Remote", description: "" }).skillsMatched, ["Email Infrastructure"]);
});

test("r/hiring posts count without a [Hiring] tag, but people looking for work never do", () => {
  const post = (title: string) => ({ data: { title, selftext: "Remote Node.js work", permalink: `/r/hiring/comments/${title.length}/x/`, author: "sam", created_utc: 1_797_000_000 } });
  const listing = { data: { children: [post("Need a Node.js developer for an automation"), post("[For Hire] Node.js developer available"), post("[Hiring] TypeScript engineer")] } };
  assert.deepEqual(parseReddit(listing, false).map((j) => j.title), ["Need a Node.js developer for an automation", "TypeScript engineer"]);
  assert.deepEqual(parseReddit(listing).map((j) => j.title), ["TypeScript engineer"]);
});

test("every news topic has a talking point that only repeats the headline", () => {
  const points = CATEGORY_KEYS.map((c) => basicTalkingPoint(c, "Sample: Vendor ships a faster parser."));
  assert.equal(new Set(points).size, CATEGORY_KEYS.length);
  for (const point of points) assert.ok(point.startsWith('I read this week that "Vendor ships a faster parser". '), point);
});

test("the same two prompts are shown all day and change the next day", () => {
  const a = promptsFor("2026-12-24");
  assert.deepEqual(promptsFor("2026-12-24"), a);
  assert.notEqual(promptsFor("2026-12-25").fde.id, a.fde.id);
  assert.notEqual(promptsFor("2026-12-25").spoken.id, a.spoken.id);
  const ids = [...FDE_PROMPTS, ...SPOKEN_PROMPTS].map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  // The Growth page tells the two drills apart by these prefixes.
  assert.ok(FDE_PROMPTS.every((p) => p.id.startsWith("fde-")) && SPOKEN_PROMPTS.every((p) => p.id.startsWith("say-")));
});

test("the question bank has five questions for each kind of call", () => {
  assert.deepEqual(QUESTION_BANK.map((s) => s.questions.length), [5, 5, 5]);
});

test("the roadmap covers all five tracks with safe links", () => {
  assert.deepEqual([...new Set(ROADMAP_ITEMS.map((i) => i.track))], [...TRACKS]);
  assert.equal(new Set(ROADMAP_ITEMS.map((i) => i.id)).size, ROADMAP_ITEMS.length);
  for (const item of ROADMAP_ITEMS) assert.ok(item.url === null || item.url.startsWith("https://"), item.title);
});

test("weeks run Monday to Sunday and a streak survives until the day is over", () => {
  assert.deepEqual(weekOf("2026-12-24"), { start: "2026-12-21", end: "2026-12-27", days: ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"] });
  assert.equal(weekOf("2026-12-27").start, "2026-12-21");
  assert.equal(weekOf("2026-12-28").start, "2026-12-28");
  assert.equal(dayStreak(["2026-12-23", "2026-12-22"], "2026-12-24"), 2);
  assert.equal(dayStreak(["2026-12-24", "2026-12-23", "2026-12-22"], "2026-12-24"), 3);
});

test("CSV export quotes awkward text and disarms spreadsheet formulas", () => {
  const csv = toCsv([{ title: 'Engineer, "Platform"', note: "line one\nline two", tags: ["a", "b"], when: new Date("2026-12-24T00:00:00Z"), empty: null }, { title: "=HYPERLINK(\"http://x\")", extra: 5 }]);
  assert.equal(csv, '\uFEFFtitle,note,tags,when,empty,extra\r\n"Engineer, ""Platform""","line one\nline two",a; b,2026-12-24T00:00:00.000Z,,\r\n"\'=HYPERLINK(""http://x"")",,,,,5\r\n');
  assert.equal(toCsv([]), "\uFEFF\r\n");
});

test("a write from another website is blocked, and same-site and script requests pass", async () => {
  const { isCrossSiteWrite, requestIdFrom } = await import("@/modules/shared/requestGuard");
  const h = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
  assert.equal(isCrossSiteWrite("POST", h({ "sec-fetch-site": "cross-site", host: "app.example" })), true);
  assert.equal(isCrossSiteWrite("POST", h({ "sec-fetch-site": "same-site", host: "app.example" })), true);
  assert.equal(isCrossSiteWrite("POST", h({ "sec-fetch-site": "same-origin", host: "app.example" })), false);
  assert.equal(isCrossSiteWrite("GET", h({ "sec-fetch-site": "cross-site" })), false);
  // Older browsers send only Origin.
  assert.equal(isCrossSiteWrite("DELETE", h({ origin: "https://evil.example", host: "app.example" })), true);
  assert.equal(isCrossSiteWrite("PATCH", h({ origin: "https://app.example", host: "app.example" })), false);
  assert.equal(isCrossSiteWrite("PUT", h({ origin: "https://app.example", host: "10.0.0.5:3000", "x-forwarded-host": "app.example" })), false);
  assert.equal(isCrossSiteWrite("POST", h({ origin: "null", host: "app.example" })), true);
  // curl, cron and the Telegram bot send neither header.
  assert.equal(isCrossSiteWrite("POST", h({ host: "app.example" })), false);
  assert.equal(requestIdFrom(h({ "x-request-id": "abc-123_DEF.456" })), "abc-123_DEF.456");
  assert.match(requestIdFrom(h({ "x-request-id": "bad id\nwith newline" })), /^[0-9a-f-]{36}$/);
});

test("configured secrets never appear in log lines or stored error messages", async () => {
  const { redact } = await import("@/modules/shared/logger");
  process.env.LLM_API_KEY = "sk-test-1234567890";
  process.env.DATABASE_URL = "postgresql://u:hunter2pass@db.example:5432/x";
  assert.equal(redact("401 Incorrect API key provided: sk-test-1234567890."), "401 Incorrect API key provided: [redacted].");
  assert.equal(redact("cannot connect to postgresql://u:hunter2pass@db.example:5432/x"), "cannot connect to [redacted]");
  assert.equal(redact("Reddit: HTTP 403"), "Reddit: HTTP 403");
});

test("an oversized request body is refused before it is parsed", async () => {
  const { MAX_BODY_BYTES, readJson, ApiError } = await import("@/modules/shared/api");
  const { z } = await import("zod");
  const post = (body: string, headers: Record<string, string> = {}) => new Request("http://x/api", { method: "POST", body, headers });
  assert.deepEqual(await readJson(post('{"a":"ok"}'), z.object({ a: z.string() })), { a: "ok" });
  const big = JSON.stringify({ a: "x".repeat(MAX_BODY_BYTES) });
  await assert.rejects(readJson(post(big), z.object({ a: z.string() })), (e: unknown) => e instanceof ApiError && e.status === 413);
  await assert.rejects(readJson(post("{}", { "content-length": String(MAX_BODY_BYTES + 1) }), z.object({})), (e: unknown) => e instanceof ApiError && e.status === 413);
  await assert.rejects(readJson(post("not json"), z.object({})), (e: unknown) => e instanceof ApiError && e.status === 400);
});

test("the link-preview lookup refuses names that point at this machine or a private network", async () => {
  const { publicLookup } = await import("@/integrations/http");
  const resolve = (host: string) => new Promise<{ code?: string; address?: unknown }>((done) => publicLookup(host, { all: false }, (error, address) => done({ code: (error as { code?: string } | null)?.code, address })));
  assert.equal((await resolve("localhost")).code, "EPRIVATE");
});

test("a LinkedIn note sounds like a person, states the 2+ years, and is never longer than 280 characters", async () => {
  const { fitNote, NOTE_LIMIT, templateNote } = await import("@/modules/linkedin/note");
  const email = templateNote({ name: "Priya Sharma", company: "Mailco", role: "Email Deliverability Engineer", context: "" });
  assert.equal(email, "Hi Priya, saw the Email Deliverability Engineer role at Mailco. I have 2+ years hands-on and built Mobius Mailer on KumoMTA (warmup, suppression, DMARC). I'm available immediately in January. Open to a quick 10-min chat this week?");
  const data = templateNote({ name: "Arun", company: "DataCo", role: "Data Engineer", context: "" });
  assert.match(data, /^Hi Arun, saw the Data Engineer role at DataCo\. I have 2\+ years hands-on and build GSC\/GA4 data pipelines and Snowflake\/SQL workflows\./);
  const fde = templateNote({ name: "", company: "Acme", role: "Forward Deployed Engineer - Acme Ltd (Remote)", context: "" });
  assert.match(fde, /^Hi, saw the Forward Deployed Engineer role at Acme\. I have 2\+ years hands-on and built QuoteRing: 7 vendor APIs plus ETL\./);
  assert.match(templateNote({ name: "Sam", company: "Acme", role: "", context: "your post on webhooks." }), /^Hi Sam, came across your post on webhooks at Acme\./);
  assert.match(templateNote({ name: "Sam", company: "Acme", role: "", context: "" }), /^Hi Sam, saw what you're building at Acme\./);
  const long = templateNote({ name: "A very long first name indeed", company: "An Extremely Long Company Name Incorporated International", role: "Senior Staff Principal Forward Deployed Solutions Implementation Engineer for Enterprise Teams", context: "x".repeat(400) });
  for (const note of [email, data, fde, long]) {
    assert.ok(note.length <= NOTE_LIMIT, `${note.length}: ${note}`);
    assert.doesNotMatch(note, /\b(customers?|revenue|\$)\b/i);
    assert.match(note, /2\+ years hands-on/);
    assert.match(note, /[.!?]$/);
    assert.equal(soundsStiff(note), false, note);
  }
  // Short enough to keep everything: the availability line and the casual question are both there.
  for (const note of [email, data, fde]) assert.match(note, /I'm available immediately in January\. Open to a quick 10-min chat this week\?$/);
  assert.equal(fitNote("One short sentence. " + "word ".repeat(100), 30), "One short sentence.");
  assert.ok(fitNote("word ".repeat(100), 50).length <= 50);
});
