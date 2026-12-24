import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORY_KEYS, type CategoryKey } from "@/modules/shared/constants";
import { basicNews, basicTip } from "@/modules/news/heuristics";
import { detectRoleType } from "@/modules/opportunities/heuristics";
import { parseReddit, type RawJob } from "@/integrations/jobFeeds";
import { shortlistJobs } from "@/modules/opportunities/ingestor";
import { showParam, textParam } from "@/modules/shared/params";
import { cleanFeedText, isUsableHeadline, sentences } from "@/modules/shared/text";

test("feed text loses WordPress footers and double-encoded entities", () => {
  const html = "<p>Mueller says noopener is fine &amp;#8217;for now&amp;#8217;.</p><p>The post <a href='x'>Your Links</a> appeared first on <a href='y'>Search Engine Journal</a>.</p>";
  assert.equal(cleanFeedText(html), "Mueller says noopener is fine ’for now’.");
  assert.equal(cleanFeedText("<p>Ship faster</p><p><a>Discussion</a> | <a>Link</a></p>"), "Ship faster");
  assert.equal(cleanFeedText("The post office opened a new branch."), "The post office opened a new branch.");
});

test("headlines that are too short or only name the source are rejected", () => {
  for (const [title, source] of [["- Search Engine Land", "Search Engine Land"], ["Search Engine Land", "Search Engine Land"], ["String", "Product Hunt"], ["News | Search Engine Land", "Search Engine Land"], ["AIChat 开源企业级多站点智能客服营销留资与人机协同系统", "GitHub"], ["", "X"]] as const) assert.ok(!isUsableHeadline(title, source), title);
  assert.ok(isUsableHeadline("Google clarifies how budget caps work", "Search Engine Land"));
});

test("sentences are not split inside abbreviations", () => {
  assert.deepEqual(sentences("One dataset shows how sites moved in U.S. search this month. Two sites changed direction this year.", 5), [
    "One dataset shows how sites moved in U.S. search this month.", "Two sites changed direction this year.",
  ]);
});

test("the fallback summary keeps the two cleanest sentences", () => {
  const { summaryBullets } = basicNews({
    title: "Node adds a faster test runner", source: "Blog", category: "DEV_TOOLS",
    excerpt: "Hey everyone 👋 welcome back to my blog! The new runner starts tests twice as fast as before. Subscribe to our newsletter for more updates. It also reports coverage without extra packages.",
  });
  assert.deepEqual(summaryBullets, ["The new runner starts tests twice as fast as before.", "It also reports coverage without extra packages."]);
});

test("a greeting is removed without losing the sentence after it", () => {
  const { summaryBullets } = basicNews({ title: "Football stickers you can peel", source: "Dev.to", category: "DEV_TOOLS", excerpt: "Hey everyone 👋  I added two new blocks to my portfolio, and both are toys. One is a sheet of football..." });
  assert.equal(summaryBullets[0], "I added two new blocks to my portfolio, and both are toys.");
});

test("tips depend on category and story", () => {
  const titles = ["Vendor cuts model pricing", "New agent framework released", "Critical vulnerability found in parser", "Quiet afternoon notes", "Series A funding for local startup"];
  const tips = new Set(CATEGORY_KEYS.flatMap((c: CategoryKey) => titles.map((t) => basicTip(c, t, ""))));
  assert.ok(tips.size >= 12, `only ${tips.size} different tips`);
  for (const tip of tips) assert.ok(!tip.includes("{tool}"), tip);
});

test("role types are detected from titles, board labels and descriptions", () => {
  const cases: [string, string, string][] = [
    ["Freelance React Developer", "", "FREELANCE"], ["Landing page gig", "", "FREELANCE"], ["Senior Engineer", "freelance\nBuild things", "FREELANCE"],
    ["Engineer", "This is project-based work for six weeks.", "FREELANCE"], ["SEO Specialist (Part Time)", "Full-Time\n", "PART_TIME"], ["Designer", "Part-Time\nx", "PART_TIME"],
    ["Webflow Developer", "Contractor\nx", "CONTRACT"], ["Node Developer (Contract)", "", "CONTRACT"], ["Engineer", "Remote. Hourly rate of $50.", "CONTRACT"],
    ["Engineer", "Full-Time\nWe hire freelance writers and contract staff.", "FULL_TIME"], ["Smart Contract Engineer", "", "FULL_TIME"], ["Contract Management Lead", "", "FULL_TIME"], ["Engineer", "We build software.", "FULL_TIME"],
  ];
  for (const [title, description, expected] of cases) assert.equal(detectRoleType(title, description), expected, `${title} / ${description}`);
});

test("Reddit listings keep only relevant [Hiring] posts", () => {
  const post = (title: string, selftext = "") => ({ data: { title, selftext, permalink: `/r/forhire/comments/${title.length}/x/`, author: "sam", created_utc: 1_797_000_000 } });
  const jobs = parseReddit({ data: { children: [post("[Hiring] React developer for a booking site - $40/hr", "Remote &amp; flexible."), post("[For Hire] React developer"), post("[Hiring] Dog walker"), post("[HIRING] Part-time SEO help")] } });
  assert.deepEqual(jobs.map((j) => [j.title, detectRoleType(j.title, j.description), j.salaryOrRate]), [
    ["React developer for a booking site - $40/hr", "FREELANCE", "$40/hr"], ["Part-time SEO help", "PART_TIME", null],
  ]);
});

test("flexible roles keep their places when full-time roles score higher", () => {
  const job = (n: number, type: string, description: string): RawJob => ({ title: `Node.js Developer ${n}`, url: `${type}${n}`, company: `C${n}${type}`, location: "Remote (Worldwide)", source: "t", description: `${type}\n${description}`, salaryOrRate: null, postedAt: new Date() });
  const full = Array.from({ length: 60 }, (_, i) => job(i, "Full-Time", "Node.js React TypeScript LLM webhooks"));
  const picked = shortlistJobs([...full, job(1, "Contract", "x"), job(2, "Part-Time", "x"), job(3, "Freelance", "x")], new Set());
  assert.equal(picked.length, 50);
  assert.deepEqual(picked.slice(0, 3).map((j) => j.url).sort(), ["Contract1", "Freelance3", "Part-Time2"]);
});

test("search parameters survive repeated, broken and extreme values", () => {
  assert.equal(textParam(["a", "b"]), "a");
  assert.equal(textParam("a\0b "), "ab");
  assert.equal(textParam("  "), undefined);
  for (const [raw, expected] of [["30.7", 30], ["x", 24], ["-5", 24], ["Infinity", 24], ["99999", 480]] as const) assert.equal(showParam(raw, 24, 480), expected);
});
