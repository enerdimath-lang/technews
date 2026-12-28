import { z } from "zod";
import { type RoleTypeKey } from "@/modules/shared/constants";
import { askJson, isLlmConfigured, text, type Draft } from "@/integrations/llm";
import { log } from "@/modules/shared/logger";
import { AVAILABILITY_LINE, EXPERIENCE_CLAIM } from "@/modules/shared/profile";
import { truncate } from "@/modules/shared/text";
import { soundsStiff, TONE_RULES } from "@/modules/shared/tone";
import { pickProject, PROJECT_LEADS, projectByKey, type Project } from "@/modules/portfolio/projects";
import { TARGET_TRACKS, type TargetCompany } from "@/integrations/target-startups";

export type PitchJob = {
  title: string; company: string; description: string; skillsMatched: string[]; roleType: RoleTypeKey; source: string;
  /** Set for a row of the target-company directory: there is no listing, so the pitch is a first hello led by that track's project. */
  target?: TargetCompany | null;
};

const isFreelanceLead = (job: PitchJob) => job.roleType === "FREELANCE" || job.source === "Reddit";
const CHAT = "Open to a quick 10-min chat this week?";
const REPO = "Happy to share the GitHub repo if you're hiring.";
/** The casual last line: offer the repository when there is a public one to share. */
const closingAsk = (job: PitchJob, project: Project) => (job.target && project.defaultRepoUrl ? REPO : CHAT);

/**
 * Four short lines with no AI, in the voice of a person and not a cover letter:
 * a natural opener, the 2+ years, one project in plain words, availability and a low-pressure ask.
 */
export function templatePitch(job: PitchJob) {
  const project = job.target ? projectByKey(TARGET_TRACKS[job.target.track].project) : pickProject(`${job.title}\n${job.description}`);
  const skills = job.skillsMatched.slice(0, 2).join(" and ");
  const opener = job.target
    ? `Hi ${job.company} team, came across your work on ${job.target.domainFocus}.`
    : isFreelanceLead(job)
      ? `Hi, saw your post "${truncate(job.title, 90)}".`
      : `Hi ${job.company} team, saw your ${truncate(job.title, 90)} role.`;
  const experience = job.target
    ? `I have ${EXPERIENCE_CLAIM} building this kind of system.`
    : `I have ${EXPERIENCE_CLAIM}${skills ? ` with ${skills}` : ""}.`;
  return { project, lines: [opener, experience, PROJECT_LEADS[project.key].pitch, `${AVAILABILITY_LINE} ${closingAsk(job, project)}`] };
}

/** A short application note, freelance DM or first hello that names the most relevant project. */
export async function draftPitch(job: PitchJob, resumeSummary: string): Promise<{ drafts: Draft; ai: boolean; project: string }> {
  const template = templatePitch(job);
  const project = template.project;
  const label = isFreelanceLead(job) ? "Freelance DM" : job.target ? "Introduction note" : "Application note";
  const subject = { label: "Subject", body: job.target ? `Quick hello from the engineer who built ${project.name}` : `${truncate(job.title, 70)} role: quick intro` };
  const wrap = (lines: string[], ai: boolean) => ({ ai, project: project.name, drafts: isFreelanceLead(job) ? [{ label, body: lines.join("\n") }] : [subject, { label, body: lines.join("\n") }] });
  if (!isLlmConfigured()) return wrap(template.lines, false);

  const kind = isFreelanceLead(job) ? "direct message to a client who posted a freelance job" : job.target ? "first hello to a company the candidate wants to work at. There is no job listing, so do not say they are applying to a posted role" : "short note to a hiring manager about a job listing";
  const out = await askJson(
    `Write a ${kind}.

${TONE_RULES}

The only facts you may state about the candidate:
- They have ${EXPERIENCE_CLAIM}. Say "2+ years"; never a different number.
- The one project to mention, in plain words: ${PROJECT_LEADS[project.key].pitch}
- ${AVAILABILITY_LINE}
Background for choosing what is relevant (do not quote it): ${truncate(resumeSummary, 600)}

Return {"lines":[4 strings]}. Exactly 4 lines:
1. A natural opener, such as "Hi ${job.company} team, saw ${job.target ? "what you're building" : "your " + truncate(job.title, 60) + " role"}." or "Hi ${job.company} team, came across your work on ...". ${job.target ? "Mention what the company builds (given below)." : "Mention one specific thing the listing needs, in its own words."}
2. The 2+ years of hands-on experience, tied to what they need.
3. ${project.name}, mentioned naturally in one or two short sentences, using only the facts above.
4. That they are available immediately in January, then one casual, low-pressure question: "${CHAT}" or "${REPO}"
Be honest and plain. Never invent employers, customers, revenue or metrics. No sign-off, no placeholders, no brackets.`,
    job.target
      ? { company: job.company, whatTheyBuild: job.target.domainFocus, rolesWanted: job.target.targetRoles }
      : { title: job.title, company: job.company, roleType: job.roleType, skillsAsked: job.skillsMatched, listing: truncate(job.description, 3000) },
    z.object({ lines: z.array(text(320)).min(3).transform((l) => l.slice(0, 4)) }),
  );
  // A draft that slips into cover-letter language is worse than the template.
  if (soundsStiff(out.lines.join(" "))) {
    log.warn("pitch.ai_sounded_stiff_using_template", { company: job.company });
    return wrap(template.lines, false);
  }
  return wrap(out.lines, true);
}
