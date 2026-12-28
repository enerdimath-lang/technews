import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { processNews } from "@/modules/news/llm";
import { scoreJobs } from "@/modules/opportunities/llm";

/** A stand-in for any OpenAI-compatible endpoint. */
let answer: (body: { response_format?: unknown }) => { status?: number; content: string } = () => ({ content: "{}" });
const requests: { auth?: string; model: string; user: string }[] = [];
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c)).on("end", () => {
    const body = JSON.parse(raw);
    requests.push({ auth: req.headers.authorization, model: body.model, user: body.messages[1].content });
    const { status = 200, content } = answer(body);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(status === 200 ? { choices: [{ message: { role: "assistant", content } }] } : { error: { message: content } }));
  });
});
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { LLM_API_KEY: "test-key", LLM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, LLM_MODEL: "test-model" });
});
after(() => server.close());

const story = (title: string) => ({ title, excerpt: "Original source sentence that is long enough.", source: "Blog", category: "DEV_TOOLS" as const });

test("with a key, each story gets its own rewrite, and a malformed row falls back alone", async () => {
  answer = () => ({
    content: `Here you go: ${JSON.stringify({ items: [
      { id: 0, plainTitle: "Simple title one", category: "AI_MODELS", summaryBullets: ["First."], actionableTip: "Tip one.", talkingPoint: "I follow this.", toolTags: ["React", "React"] },
      { id: 1, plainTitle: "Simple title two", category: "DEV_TOOLS", summaryBullets: ["Second."], actionableTip: "Tip two.", toolTags: [] },
      { id: 2, plainTitle: "", category: "NOPE" },
    ] })}`,
  });
  const { results, error } = await processNews([story("Raw one"), story("Raw two"), story("Raw three")]);
  assert.equal(error, null);
  assert.deepEqual(results[0], { plainTitle: "Simple title one", category: "AI_MODELS", summaryBullets: ["First."], actionableTip: "Tip one.", talkingPoint: "I follow this.", toolTags: ["React"], aiProcessed: true });
  assert.equal(results[1]!.actionableTip, "Tip two.");
  // A row without a talking point keeps its rewrite and gets the keyword version of that one field.
  assert.deepEqual([results[1]!.aiProcessed, results[1]!.talkingPoint.startsWith('I read this week that "Simple title two".')], [true, true]);
  assert.deepEqual([results[2]!.aiProcessed, results[2]!.plainTitle], [false, "Raw three"]);
  assert.deepEqual([requests[0]!.auth, requests[0]!.model], ["Bearer test-key", "test-model"]);
});

test("a rejected key keeps the basic version and reports the problem", async () => {
  answer = () => ({ status: 401, content: "bad key" });
  const { results, error } = await processNews([story("Raw one")]);
  assert.match(error!, /bad key/);
  assert.equal(results[0]!.aiProcessed, false);
});

test("servers without JSON mode are retried without it", async () => {
  answer = (body) => (body.response_format ? { status: 400, content: "response_format is not supported" } : { content: JSON.stringify({ items: [{ id: 0, title: "Dev", company: "Acme", location: "Remote", roleType: "FULL_TIME", matchScore: 70, matchReason: "Fits.", skillsMatched: [] }] }) });
  const { results, error } = await scoreJobs([{ title: "Dev", company: "Acme", location: "Remote", source: "t", description: "Contract\nNode.js work" }]);
  assert.equal(error, null);
  // The job board's own label is more reliable than the model's guess.
  assert.deepEqual([results[0]!.aiProcessed, results[0]!.roleType], [true, "CONTRACT"]);
});
