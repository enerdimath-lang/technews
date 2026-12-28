import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveFocus } from "@/modules/mentor/focus";
import type { MentorContext } from "@/modules/mentor/context";
import type { MentorMessage } from "@/modules/mentor/modes";
import { scriptedReply } from "@/modules/mentor/scripted";
import { MASTERY_IDS, masteryId, modulesOf, PROJECT_WALKTHROUGHS, projectFocus, walkthroughOf } from "@/modules/portfolio/projectModules";
import { PROJECTS } from "@/modules/portfolio/projects";

test("each of the three projects has a six-step flow and every module explained in four fields", () => {
  assert.deepEqual(PROJECT_WALKTHROUGHS.map((p) => p.key), PROJECTS.map((p) => p.key));
  assert.deepEqual(PROJECT_WALKTHROUGHS.map((p) => modulesOf(p).length), [61, 63, 64]);
  for (const p of PROJECT_WALKTHROUGHS) {
    assert.ok(p.name && p.oneLine && p.stack.length >= 3 && p.flow.title, p.key);
    assert.equal(p.flow.steps.length, 6, p.key);
    for (const step of p.flow.steps) assert.ok(step.title && step.detail.length > 20, `${p.key}: ${step.title}`);
    const modules = modulesOf(p);
    assert.equal(new Set(modules.map((m) => m.id)).size, modules.length, `${p.key} repeats a module id`);
    assert.equal(new Set(modules.map((m) => m.path)).size, modules.length, `${p.key} repeats a path`);
    for (const m of modules) {
      assert.match(m.id, /^[a-z0-9-]+$/, m.id);
      for (const field of [m.name, m.path, m.whatItDoes, m.whyWeBuiltIt, m.howItWorks, m.interviewLine]) assert.ok(field.trim().length > 3, `${p.key}/${m.id}`);
      // The interview line is said in the first person.
      assert.match(m.interviewLine, /\b(I|my|we|our)\b/i, `${p.key}/${m.id}: ${m.interviewLine}`);
    }
  }
  // Mobius Mailer: every folder of modules/ and integrations/, plus the frontend.
  const mailer = modulesOf(walkthroughOf("mobius-mailer"));
  assert.deepEqual([mailer.filter((m) => m.path.startsWith("backend/src/modules/")).length, mailer.filter((m) => m.path.startsWith("backend/src/integrations/")).length], [57, 5]);
});

test("mastery ticks have their own ids, and an unknown project falls back to the first", () => {
  assert.equal(MASTERY_IDS.size, 61 + 63 + 64);
  const p = walkthroughOf("seo-platform");
  assert.equal(masteryId(p, modulesOf(p)[0]!), `pm:seo-platform:${modulesOf(p)[0]!.id}`);
  for (const id of MASTERY_IDS) assert.match(id, /^pm:(quotering|mobius-mailer|seo-platform):[a-z0-9-]+$/);
  assert.deepEqual([walkthroughOf("nope").key, walkthroughOf(undefined).key], ["quotering", "quotering"]);
});

const ctx = { today: "2026-12-28" } as MentorContext;
const talk = (...lines: string[]): MentorMessage[] => lines.map((content, i) => ({ role: i % 2 ? "user" : "mentor", content }));

test("the mentor can practise a whole project: the flow first, then each module, with a model answer", () => {
  const focus = projectFocus("project-mobius-mailer")!;
  assert.deepEqual([focus.kind, focus.label, focus.topics.length, focus.facts!.length, focus.answers!.length], ["project", "Mobius Mailer", 64, 64, 64]);
  assert.equal(resolveFocus("project-quotering")?.label, "QuoteRing");
  assert.equal(resolveFocus("llm-rag")?.kind, "module");
  assert.deepEqual([resolveFocus("project-nope"), projectFocus(undefined)], [null, null]);

  const opening = scriptedReply("interview", "salary", [], ctx, focus);
  assert.match(opening.say, /^Let's practise explaining Mobius Mailer out loud\. One question at a time\. Walk me through the end-to-end flow/);
  const next = scriptedReply("interview", "salary", talk(opening.say, "A user presses send, the campaign is validated and suppressed addresses are removed, then jobs are queued and KumoMTA delivers them."), ctx, focus);
  assert.ok(next.say.includes(`explain ${focus.topics[1]}`), next.say);
  // Without AI, the model answer is the walkthrough's own text for the question that was asked.
  assert.equal(next.feedback?.upgradedAnswer, focus.answers![0]);
  assert.ok(next.feedback!.score >= 1 && next.feedback!.score <= 10);
});
