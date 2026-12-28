import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALL_MODULES, CURRICULUM, MASTERY_TRACKS, trackOf, daysFor, hoursLeft, ITEM_IDS, itemsOf, PACES, PLAN_WEEKS, planWeek, PRINCIPLES, quizFocus, weeksFor,
} from "@/modules/growth/curriculum";
import type { MentorContext } from "@/modules/mentor/context";
import type { MentorMessage } from "@/modules/mentor/modes";
import { scriptedReply } from "@/modules/mentor/scripted";

test("the curriculum has its four study sections and twelve principles", () => {
  assert.deepEqual(CURRICULUM.map((s) => s.id), ["foundations", "technical", "client-floor", "sap-bonus"]);
  assert.deepEqual(CURRICULUM.map((s) => s.modules.length), [5, 8, 8, 2]);
  assert.deepEqual(PRINCIPLES.map((p) => p.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const p of PRINCIPLES) assert.ok(p.title && p.short && p.detail, `principle ${p.n}`);
});

test("every module has simple notes, key rules and two interview answers short enough to say aloud", async () => {
  const { MODULE_NOTES } = await import("@/modules/growth/curriculumNotes");
  assert.deepEqual(Object.keys(MODULE_NOTES).sort(), ALL_MODULES.map((m) => m.id).sort());
  const words = (text: string) => text.trim().split(/\s+/).length;
  for (const m of ALL_MODULES) {
    const { simpleConcept, keyRulesOrSyntax, example, interviewQnA } = m.notes;
    const sentences = simpleConcept.split(/(?<=[.?!])\s+/).length;
    assert.ok(sentences >= 3 && sentences <= 6, `${m.id}: ${sentences} sentences`);
    assert.ok(keyRulesOrSyntax.length >= 4 && keyRulesOrSyntax.length <= 6, `${m.id}: ${keyRulesOrSyntax.length} rules`);
    assert.equal(new Set(keyRulesOrSyntax).size, keyRulesOrSyntax.length, m.id);
    assert.ok(example === undefined || example.trim().length > 20, m.id);
    assert.equal(interviewQnA.length, 2, m.id);
    for (const qa of interviewQnA) {
      assert.ok(qa.question.length > 15, `${m.id}: ${qa.question}`);
      // About 30 seconds at a calm speaking pace.
      assert.ok(words(qa.answer) >= 45 && words(qa.answer) <= 100, `${m.id}: ${words(qa.answer)} words: ${qa.question}`);
    }
  }
});

test("there are three mastery tracks: FDE keeps its 23 modules, email and SEO have 8 each", () => {
  assert.deepEqual(MASTERY_TRACKS.map((t) => [t.id, t.sections.flatMap((s) => s.modules).length, t.planned]), [["", 23, true], ["email", 8, false], ["seo", 8, false]]);
  assert.equal(MASTERY_TRACKS[0].sections, CURRICULUM);
  assert.equal(ALL_MODULES.length, 39);
  assert.deepEqual([trackOf("email").id, trackOf("seo").id, trackOf("nope").id, trackOf(undefined).id], ["email", "seo", "", ""]);
  for (const t of MASTERY_TRACKS.slice(1)) for (const m of t.sections.flatMap((s) => s.modules)) assert.ok(m.id.startsWith(`${t.id}-`) && m.weeks === null, m.id);
  // A quiz on a module names the track it belongs to.
  assert.equal(quizFocus("email-kumomta")?.detail, "Email Infrastructure & KumoMTA");
  assert.equal(quizFocus("seo-ai-search")?.kind, "module");
  assert.ok(ITEM_IDS.has("email-smtp:t1") && ITEM_IDS.has("seo-automation:a2"));
});

test("every module has topics, an assignment, free https links and unique item ids", () => {
  assert.equal(new Set(ALL_MODULES.map((m) => m.id)).size, ALL_MODULES.length);
  for (const m of ALL_MODULES) {
    assert.match(m.id, /^[a-z0-9-]+$/, m.id);
    assert.ok(m.topics.length >= 3 && m.assignments.length >= 1 && m.hours > 0, m.id);
    assert.ok(m.resources.length >= 2, `${m.id} needs links`);
    assert.equal(new Set(m.resources.map((l) => l.url)).size, m.resources.length, `${m.id} repeats a link`);
    for (const link of m.resources) assert.ok(link.label && link.url.startsWith("https://"), `${m.id}: ${link.url}`);
  }
  for (const m of ALL_MODULES) {
    assert.ok(m.videos.length >= 1 && m.videos.length <= 3, `${m.id} needs 1 to 3 videos`);
    for (const v of m.videos) assert.ok(v.label && v.url.startsWith("https://www.youtube.com/results?search_query=") && !v.url.includes(" "), `${m.id}: ${v.url}`);
  }
  assert.equal(ITEM_IDS.size, ALL_MODULES.reduce((sum, m) => sum + m.topics.length + m.assignments.length, 0));
  assert.ok(ITEM_IDS.has("python-enterprise:t1") && ITEM_IDS.has("python-enterprise:a3"));
});

test("the plan covers weeks 1 to 16 in order with no gap", () => {
  const planned = ALL_MODULES.filter((m) => m.weeks);
  const weeks = new Set(planned.flatMap((m) => Array.from({ length: m.weeks![1] - m.weeks![0] + 1 }, (_, i) => m.weeks![0] + i)));
  assert.deepEqual([...weeks], Array.from({ length: PLAN_WEEKS }, (_, i) => i + 1));
  for (const [i, m] of planned.entries()) assert.ok(i === 0 || m.weeks![0] >= planned[i - 1]!.weeks![0], m.id);
  // Foundations and the bonus track sit outside the numbered weeks.
  for (const id of ["foundations", "sap-bonus"]) assert.ok(CURRICULUM.find((s) => s.id === id)!.modules.every((m) => m.weeks === null));
});

test("pace maths: full-time is 4 hours a day, and remaining hours follow the ticks", () => {
  assert.equal(PACES.WORKDAY.blocks.reduce((sum, b) => sum + b.minutes, 0), 60);
  assert.deepEqual(PACES.FULL_TIME.blocks.map((b) => b.minutes), [30, 150, 60]);
  assert.equal(PACES.FULL_TIME.blocks.reduce((sum, b) => sum + b.minutes, 0), 240);
  assert.deepEqual([daysFor(14, "WORKDAY"), daysFor(14, "FULL_TIME"), daysFor(0.1, "WORKDAY")], [14, 6, 1]);
  assert.deepEqual([weeksFor(12, "WORKDAY"), weeksFor(15, "FULL_TIME"), weeksFor(16, "FULL_TIME"), weeksFor(0, "WORKDAY")], [2, 1, 2, 0]);
  const m = ALL_MODULES.find((x) => x.id === "python-enterprise")!;
  const items = itemsOf(m);
  assert.equal(hoursLeft(m, new Set()), m.hours);
  assert.equal(hoursLeft(m, new Set(items.map((i) => i.id))), 0);
  assert.equal(hoursLeft(m, new Set(items.slice(0, items.length / 2).map((i) => i.id))), m.hours / 2);
  assert.deepEqual([planWeek("2026-12-28", "2026-12-28"), planWeek("2026-12-28", "2027-01-03"), planWeek("2026-12-28", "2027-01-04"), planWeek("2026-12-28", "2027-04-19")], [1, 1, 2, 17]);
});

const ctx = { today: "2026-12-28" } as MentorContext;
const talk = (...lines: string[]): MentorMessage[] => lines.map((content, i) => ({ role: i % 2 ? "user" : "mentor", content }));

test("a quiz focus resolves modules and principles, and nothing else", () => {
  assert.equal(quizFocus("llm-rag")?.kind, "module");
  assert.equal(quizFocus("principle-4")?.label, "Principle 4: Confidence Under Uncertainty");
  assert.deepEqual([quizFocus("principle-13"), quizFocus("nope"), quizFocus(undefined), quizFocus("")], [null, null, null, null]);
});

test("the scripted mentor quizzes on the chosen module and scores each answer", () => {
  const focus = quizFocus("llm-rag")!;
  const opening = scriptedReply("interview", "salary", [], ctx, focus);
  assert.ok(opening.say.includes(focus.label) && opening.say.includes(focus.topics[0]!));
  assert.equal(opening.feedback, null);
  const next = scriptedReply("interview", "salary", talk(opening.say, "Machine learning learns patterns from data, deep learning uses neural networks, generative AI creates new content and agentic AI takes actions with tools."), ctx, focus);
  assert.ok(next.say.includes(focus.topics[1]!));
  assert.ok(next.feedback && next.feedback.score >= 1 && next.feedback.score <= 10);
  assert.ok(next.feedback.fixes.some((f) => f.includes("cannot check facts")));
  const principle = scriptedReply("interview", "salary", [], ctx, quizFocus("principle-5"));
  assert.ok(principle.say.includes("Principle 5: Speed"));
  // Without a focus the ordinary interview is unchanged.
  assert.ok(scriptedReply("interview", "salary", [], ctx).say.startsWith("I am your interviewer today."));
});
