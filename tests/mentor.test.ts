import assert from "node:assert/strict";
import { test } from "node:test";
import { FDE_PROMPTS } from "@/modules/growth/prompts";
import { analyseSpeech, highlightFillers, paceFor, withoutFillers } from "@/modules/mentor/clarity";
import type { MentorContext } from "@/modules/mentor/context";
import { feedbackSpeech, MENTOR_MODE_KEYS, ROLEPLAY_PRESET_KEYS, type MentorMessage } from "@/modules/mentor/modes";
import { ruleFeedback, scriptedReply } from "@/modules/mentor/scripted";

const ctx: MentorContext = {
  today: "2026-12-24",
  news: { unread: 12, readToday: 0 },
  jobs: { appliedToday: 0, linkedInRequestsToday: 0, appliedThisWeek: 2, pitchesThisWeek: 1, callsThisWeek: 0, practiceDaysThisWeek: 1, followUpsDue: 1, followUps: [{ title: "Deliverability Engineer", company: "Acme" }], topNew: [{ title: "Forward Deployed Engineer", company: "Beta", matchScore: 91 }] },
  accountability: { priority: "", decision: "", promise: "", streak: 3 },
  resumeSummary: "Backend and integration engineer.",
  projects: [],
};
const talk = (...lines: string[]): MentorMessage[] => lines.map((content, i) => ({ role: i % 2 ? "user" : "mentor", content }));

test("words per minute and filler words are measured from the transcript", () => {
  const text = "Um so basically I verify the signature first and then, you know, I insert the event under a unique key like always";
  const clarity = analyseSpeech(text, 10);
  assert.equal(clarity.words, 22);
  assert.equal(clarity.wpm, 132);
  assert.equal(clarity.pace, "good");
  assert.deepEqual(clarity.fillers.map((f) => f.word).sort(), ["basically", "like", "um", "you know"]);
  assert.equal(clarity.fillerCount, 4);
  // A typed answer has no duration, so it gets fillers but no pace.
  assert.deepEqual([analyseSpeech(text, 0).wpm, analyseSpeech(text, 0).pace], [null, null]);
  assert.deepEqual([paceFor(80), paceFor(110), paceFor(150), paceFor(190)], ["too slow", "calm", "good", "fast"]);
});

test("filler words are highlighted as whole words only", () => {
  assert.deepEqual(highlightFillers("I actually like it").filter((p) => p.filler).map((p) => p.text), ["actually", "like"]);
  // "likely" and "umbrella" contain fillers but are not fillers.
  assert.equal(highlightFillers("It is likely an umbrella term").some((p) => p.filler), false);
  assert.equal(highlightFillers("Um, yes").map((p) => p.text).join(""), "Um, yes");
  assert.equal(withoutFillers("um, basically I mean the queue is, like, in Postgres"), "the queue is, in Postgres");
});

test("the scripted check-in uses real numbers and logs the three lines in order", () => {
  const opening = scriptedReply("checkin", "salary", [], ctx);
  assert.match(opening.say, /read 0 stories, and 12 are unread/);
  assert.match(opening.say, /1 follow-up is due/);
  assert.match(opening.say, /have you read today's tech news\?$/);
  assert.equal(opening.log, null);
  // Nothing is marked read, so "yes" is gently contradicted.
  assert.match(scriptedReply("checkin", "salary", talk("q", "yes I did"), ctx).say, /nothing marked read today/);
  assert.match(scriptedReply("checkin", "salary", talk("q", "a", "q", "not yet"), ctx).say, /follow-up to Acme.*number one priority/s);
  assert.deepEqual(scriptedReply("checkin", "salary", talk("q", "a", "q", "a", "q", "Ship the pitch"), ctx).log, { priority: "Ship the pitch" });
  assert.deepEqual(scriptedReply("checkin", "salary", talk("q", "a", "q", "a", "q", "a", "q", "Chose Neon"), ctx).log, { decision: "Chose Neon" });
  assert.deepEqual(scriptedReply("checkin", "salary", talk("q", "a", "q", "a", "q", "a", "q", "a", "q", "Called Ravi"), ctx).log, { promise: "Called Ravi" });
});

test("the scripted interviewer asks one question, then scores the answer and asks the next", () => {
  const first = scriptedReply("interview", "salary", [], ctx);
  assert.equal(first.feedback, null);
  assert.match(first.say, /\?$/);
  const second = scriptedReply("interview", "salary", talk(first.say, "I am not sure"), ctx);
  assert.ok(second.feedback && second.feedback.score >= 1 && second.feedback.score <= 4, `score ${second.feedback?.score}`);
  assert.notEqual(second.say, first.say);
  assert.match(feedbackSpeech(second.feedback!), /^Score: \d+ out of 10\. .*Try saying it like this\./);
});

test("an answer that covers the key points scores higher than a vague one", () => {
  const prompt = FDE_PROMPTS.find((p) => p.id === "fde-webhook-twice")!;
  const strong = "First I verify the signature over the raw body before anything else is parsed. Then I insert the event under a unique provider and event id key, so the duplicate hits the unique constraint and is dropped. The follow-up job is queued in the same transaction as the insert, and only then do I answer 200 to the provider, so there is never a moment where an event exists without its job or a job without its event.";
  const vague = "Um, basically, like, we handle it, you know, it is actually fine, um, like nothing happens.";
  const good = ruleFeedback(strong, prompt);
  const weak = ruleFeedback(vague, prompt);
  assert.ok(good.score >= 8, `strong scored ${good.score}`);
  assert.ok(weak.score <= 4, `vague scored ${weak.score}`);
  assert.ok(weak.fixes.some((f) => /filler/.test(f)));
  assert.ok(good.upgradedAnswer.includes(prompt.points[0]!));
});

test("every roleplay scene opens in character, and the decision helper saves the choice", () => {
  for (const preset of ROLEPLAY_PRESET_KEYS) assert.match(scriptedReply("roleplay", preset, [], ctx).say, /^Scene: .+\. I am playing /, preset);
  const turns = talk("q", "A is stay, B is leave", "q", "A is slow, B is risky", "q", "A", "q", "I choose B");
  const decided = scriptedReply("roleplay", "decision", turns, ctx);
  assert.deepEqual(decided.log, { decision: "I choose B" });
  assert.match(decided.say, /^Decided\./);
  assert.equal(scriptedReply("roleplay", "salary", turns, ctx).log, null);
});

test("without an AI key the coach cleans English and is honest that Telugu needs the AI", () => {
  const telugu = scriptedReply("coach", "salary", talk("q", "నేను రేపు ఇంటర్వ్యూకి వెళ్తున్నాను"), ctx);
  assert.match(telugu.say, /translation needs the AI/);
  assert.ok(telugu.telugu);
  assert.match(scriptedReply("coach", "salary", talk("q", "um basically i want to like change my job"), ctx).say, /: I want to change my job\. /);
  for (const mode of MENTOR_MODE_KEYS) assert.ok(scriptedReply(mode, "salary", [], ctx).say.length > 20, mode);
});
