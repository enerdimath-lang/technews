import { z } from "zod";
import { ROLE_TYPES, type RoleTypeKey } from "@/modules/shared/constants";
import { askJson, isLlmConfigured, text, type Draft } from "@/integrations/llm";
import { sentences, truncate } from "@/modules/shared/text";
import { pickProject } from "@/modules/portfolio/projects";

export type PitchJob = { title: string; company: string; description: string; skillsMatched: string[]; roleType: RoleTypeKey; source: string };

const isFreelanceLead = (job: PitchJob) => job.roleType === "FREELANCE" || job.source === "Reddit";

/** Four lines with no AI: the listing, one real project, the saved summary, a next step. */
export function templatePitch(job: PitchJob, resumeSummary: string) {
  const project = pickProject(`${job.title}\n${job.description}`);
  const skills = job.skillsMatched.slice(0, 3).join(", ") || "Node.js, TypeScript and API integrations";
  const summary = sentences(resumeSummary, 1, 260)[0] ?? truncate(resumeSummary, 260);
  const lines = isFreelanceLead(job)
    ? [`Hi, I saw your post "${truncate(job.title, 90)}" and it is close to what I build: ${skills}.`]
    : [`Hi ${job.company} team, I am applying for the ${job.title} role. It lines up with my main work: ${skills}.`];
  lines.push(
    `Relevant proof: ${project.proof}.`,
    `About me: ${summary}`,
    `Could we do a 15-minute call this week? I can walk you through the ${project.name} code and demo live.`,
  );
  return { project, lines };
}

/** A four-line application note or freelance DM that names the most relevant project. */
export async function draftPitch(job: PitchJob, resumeSummary: string): Promise<{ drafts: Draft; ai: boolean; project: string }> {
  const template = templatePitch(job, resumeSummary);
  const project = template.project;
  const label = isFreelanceLead(job) ? "Freelance DM" : "Application note";
  const subject = { label: "Subject", body: `${job.title}: ${project.name} builder, ${ROLE_TYPES[job.roleType].toLowerCase()}` };
  const wrap = (lines: string[], ai: boolean) => ({ ai, project: project.name, drafts: isFreelanceLead(job) ? [{ label, body: lines.join("\n") }] : [subject, { label, body: lines.join("\n") }] });
  if (!isLlmConfigured()) return wrap(template.lines, false);

  const out = await askJson(
    `Write a short ${isFreelanceLead(job) ? "direct message to a client who posted a freelance job" : "application note to a hiring manager"}.

The candidate's resume summary:
${resumeSummary}

The one project to mention, with the only facts you may state about it:
${project.name}: ${project.tagline} Proof: ${project.proof}.

Return {"lines":[4 strings]}. Exactly 4 lines, each one sentence under 32 words:
1. A specific point about what this listing needs. Use its own words.
2. How ${project.name} shows the candidate has done that kind of work. Use only the facts above.
3. One more relevant strength taken from the resume summary.
4. A small next step: a 15-minute call or a live walkthrough of ${project.name}.
For a data engineering role, foreground the candidate's hands-on automated GSC/GA4 pipelines and Snowflake/SQL workflows when relevant to the listing.
Be honest and plain. Never invent employers, customers, revenue, metrics or years of experience. No greeting line by itself, no sign-off, no placeholders.`,
    { title: job.title, company: job.company, roleType: job.roleType, skillsAsked: job.skillsMatched, listing: truncate(job.description, 3000) },
    z.object({ lines: z.array(text(320)).min(3).transform((l) => l.slice(0, 4)) }),
  );
  return wrap(out.lines, true);
}
