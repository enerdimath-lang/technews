import type { QuizFocus } from "@/modules/growth/curriculum";
import type { ProjectKey } from "@/modules/portfolio/projects";
import { MOBIUS_MAILER } from "@/modules/portfolio/walkthroughs/mobius-mailer";
import { QUOTERING } from "@/modules/portfolio/walkthroughs/quotering";
import { SEO_PLATFORM } from "@/modules/portfolio/walkthroughs/seo-platform";

/**
 * A module-by-module walkthrough of your three projects, in simple English, so you
 * can learn each one and explain it out loud. The text lives in ./walkthroughs and was
 * written from each repository's code, README and architecture notes; where it and the
 * code disagree, the code is right. Server-side only: it is large, so do not import it
 * from a client component.
 */
export type ProjectModule = {
  /** Unique inside its project. */
  id: string;
  name: string;
  /** Folder or file in the project's repository. */
  path: string;
  whatItDoes: string;
  whyWeBuiltIt: string;
  howItWorks: string;
  /** One sentence to say out loud in an interview. */
  interviewLine: string;
};
export type ProjectWalkthrough = {
  key: ProjectKey;
  name: string;
  oneLine: string;
  stack: string[];
  /** One real user action traced from where it starts to where it ends, in six steps. */
  flow: { title: string; steps: { title: string; detail: string }[] };
  groups: { title: string; modules: ProjectModule[] }[];
};

export const PROJECT_WALKTHROUGHS: [ProjectWalkthrough, ...ProjectWalkthrough[]] = [QUOTERING, MOBIUS_MAILER, SEO_PLATFORM];
export const walkthroughOf = (key: string | undefined | null) => PROJECT_WALKTHROUGHS.find((p) => p.key === key) ?? PROJECT_WALKTHROUGHS[0];
export const modulesOf = (p: ProjectWalkthrough) => p.groups.flatMap((g) => g.modules);

/** The id a "Mark understood" tick is stored under. The prefix keeps it apart from curriculum ticks in the same table. */
export const masteryId = (p: ProjectWalkthrough, m: ProjectModule) => `pm:${p.key}:${m.id}`;
export const MASTERY_IDS: ReadonlySet<string> = new Set(PROJECT_WALKTHROUGHS.flatMap((p) => modulesOf(p).map((m) => masteryId(p, m))));

/** What the Voice Mentor quizzes on for "Practice explaining this project out loud": the flow first, then every module. */
export function projectFocus(id: string | undefined | null): QuizFocus | null {
  const p = PROJECT_WALKTHROUGHS.find((x) => `project-${x.key}` === id);
  if (!p) return null;
  const modules = modulesOf(p);
  const flow = p.flow.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.detail}`).join(" ");
  return {
    id: `project-${p.key}`,
    kind: "project",
    label: p.name,
    topics: [`the end-to-end flow (${p.flow.title})`, ...modules.map((m) => `the ${m.name} module`)],
    facts: [flow, ...modules.map((m) => `${m.whatItDoes} ${m.whyWeBuiltIt} ${m.howItWorks}`)],
    answers: [p.flow.steps.map((s) => s.detail).join(" "), ...modules.map((m) => `${m.interviewLine} ${m.whatItDoes} ${m.whyWeBuiltIt}`)],
    detail: p.oneLine,
  };
}
