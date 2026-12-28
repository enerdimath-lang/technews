import { z } from "zod";
import { askJson, isLlmConfigured } from "@/integrations/llm";
import { log } from "@/modules/shared/logger";
import { pickProject, PROJECT_LEADS, type ProjectKey } from "@/modules/portfolio/projects";

/** LinkedIn allows 300 characters on a connection note; 280 leaves room for a last-second edit. */
export const NOTE_LIMIT = 280;

export type NoteInput = {
  name: string; company: string; role: string; context: string;
  /** Set for a target company: there is no listing, `context` says what the company builds, and this project leads the note. */
  lead?: ProjectKey;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Cuts at a sentence or word end, never mid-word, and never leaves a dangling comma. */
export function fitNote(text: string, limit = NOTE_LIMIT) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (sentence > limit * 0.55) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s-]+$/, "")}.`;
}

/** What you have built, in the few words that fit: the part that is most relevant to this person comes first. */
function background(about: string) {
  if (/\b(data engineer(?:ing)?|etl|analytics engineer|data pipelines?|snowflake|sql|postgres(?:ql)?|data ingestion|automated reporting)\b/i.test(about)) {
    return "I build automated GSC/GA4 data pipelines and production Snowflake/SQL workflows";
  }
  const project = pickProject(about);
  if (project.key === "mobius-mailer") return "I build email infrastructure on KumoMTA, plus AI agents and FDE-style integrations";
  if (project.key === "seo-platform") return "I build SEO automation, AI agents and FDE-style integrations in TypeScript";
  return "I build FDE-style integrations and AI agents in TypeScript, and KumoMTA email infrastructure";
}

/** A note with no AI: who they are, what you build, one honest ask. Always within the limit. */
export function templateNote({ name, company, role: listedRole, context, lead }: NoteInput) {
  if (lead) {
    const hi = firstName(name) ? `Hi ${firstName(name)},` : "Hi,";
    const why = context.trim() ? `I follow ${company}'s work on ${context.trim().replace(/[.!?]+$/, "")}` : `I follow the work ${company} is doing`;
    const long = `${hi} ${why}. ${PROJECT_LEADS[lead].note}. I would be glad to connect.`;
    // Too long: the proof matters more than the reason.
    return long.length <= NOTE_LIMIT ? long : fitNote(`${hi} ${PROJECT_LEADS[lead].note}. I follow ${company}'s work and would be glad to connect.`);
  }
  // Listings often end the title with " - Company" or a location; the note only needs the role itself.
  const role = listedRole.split(/\s[–—|-]\s/)[0]!.trim();
  const hello = firstName(name) ? `Hi ${firstName(name)},` : "Hi,";
  const about = `${role} ${context} ${company}`;
  const reason = role.trim()
    ? `I saw the ${role.trim()} role at ${company}`
    : context.trim() ? `I am reaching out about ${context.trim().replace(/[.!?]+$/, "")} at ${company}` : `I follow the work ${company} is doing`;
  const full = `${hello} ${reason}. ${background(about)}. I would be glad to connect and hear how your team approaches this.`;
  if (full.length <= NOTE_LIMIT) return full;
  // Long role or company names: drop the closing line before touching the facts.
  return fitNote(`${hello} ${reason}. ${background(about)}. Glad to connect.`);
}

/** A personalised connection request of at most 280 characters. Falls back to the template if the AI is off, fails or runs long. */
export async function draftLinkedInNote(input: NoteInput): Promise<{ note: string; ai: boolean }> {
  const template = templateNote(input);
  if (!isLlmConfigured()) return { note: template, ai: false };
  try {
    const { note } = await askJson(
      `Write a LinkedIn connection request note from a backend and integration engineer in India.
${input.lead ? "There is no job listing: this is a first contact with someone at a company they admire, so do not mention applying to a role. " : ""}Their real background, the only facts you may use: ${input.lead ? PROJECT_LEADS[input.lead].note : background(`${input.role} ${input.context}`)}. Projects: QuoteRing (missed-call recovery with Twilio, Stripe and Claude), Mobius Mailer (email platform and KumoMTA control plane), an SEO automation platform.
Return {"note": string}. Hard limit: ${NOTE_LIMIT} characters including spaces. Two or three short sentences: a greeting with their first name if given, one specific reason for connecting with this person at this company, one line of relevant background, and a light ask to connect.
No flattery, no "I hope this finds you well", no emojis, no hashtags, no links. Never claim customers, employers, revenue or years of experience.`,
      input,
      z.object({ note: z.string().trim().min(40) }),
    );
    const clean = note.replace(/\s+/g, " ").trim();
    // A note that had to be cut would read badly, so an over-long answer uses the template instead.
    return clean.length <= NOTE_LIMIT ? { note: clean, ai: true } : { note: template, ai: false };
  } catch (error) {
    log.warn("linkedin.ai_failed_using_template", { error: (error as Error).message });
    return { note: template, ai: false };
  }
}
