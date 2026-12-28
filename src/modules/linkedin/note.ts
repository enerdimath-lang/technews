import { z } from "zod";
import { askJson, isLlmConfigured } from "@/integrations/llm";
import { log } from "@/modules/shared/logger";
import { AVAILABILITY_LINE } from "@/modules/shared/profile";
import { soundsStiff, TONE_RULES } from "@/modules/shared/tone";
import { pickProject, PROJECT_LEADS, projectByKey, type ProjectKey } from "@/modules/portfolio/projects";

/** LinkedIn allows 300 characters on a connection note; 280 leaves room for a last-second edit. */
export const NOTE_LIMIT = 280;

export type NoteInput = {
  name: string; company: string; role: string; context: string;
  /** Set for a target company: there is no listing, `context` says what the company builds, and this project leads the note. */
  lead?: ProjectKey;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const CHAT = "Open to a quick 10-min chat this week?";
const REPO = "Happy to share the GitHub repo if you're hiring.";

/** Cuts at a sentence or word end, never mid-word, and never leaves a dangling comma. */
export function fitNote(text: string, limit = NOTE_LIMIT) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (sentence > limit * 0.55) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s-]+$/, "")}.`;
}

/** What you have built, in the few words that fit a note: the part most relevant to this person. */
function background(about: string, lead?: ProjectKey) {
  if (lead) return PROJECT_LEADS[lead].note;
  if (/\b(data engineer(?:ing)?|etl|analytics engineer|data pipelines?|snowflake|sql|postgres(?:ql)?|data ingestion|automated reporting)\b/i.test(about)) {
    return "build GSC/GA4 data pipelines and Snowflake/SQL workflows";
  }
  return PROJECT_LEADS[pickProject(about).key].note;
}

/**
 * A note with no AI, in a friendly human voice: a natural opener, the 2+ years and one project,
 * availability, and a low-pressure ask. Always within the limit: the least important parts go first.
 */
export function templateNote({ name, company, role: listedRole, context, lead }: NoteInput) {
  // Listings often end the title with " - Company" or a location; the note only needs the role itself.
  const role = listedRole.split(/\s[–—|-]\s/)[0]!.trim();
  const hi = firstName(name) ? `Hi ${firstName(name)},` : "Hi,";
  const about = context.trim().replace(/[.!?]+$/, "");
  const opener = lead
    ? about ? `came across ${company}'s work on ${about}.` : `saw what you're building at ${company}.`
    : role ? `saw the ${role} role at ${company}.` : about ? `came across ${about} at ${company}.` : `saw what you're building at ${company}.`;
  const shortOpener = `saw what you're building at ${company}.`;
  const proof = `I have 2+ years hands-on and ${background(`${role} ${context} ${company}`, lead)}.`;
  const ask = lead && projectByKey(lead).defaultRepoUrl ? REPO : CHAT;
  const versions = [
    `${hi} ${opener} ${proof} ${AVAILABILITY_LINE} ${ask}`,
    `${hi} ${opener} ${proof} ${ask}`,
    `${hi} ${shortOpener} ${proof} ${AVAILABILITY_LINE} ${ask}`,
    `${hi} ${shortOpener} ${proof} ${ask}`,
  ];
  return versions.find((note) => note.length <= NOTE_LIMIT) ?? fitNote(`${hi} ${proof} ${ask}`);
}

/** A personalised connection request of at most 280 characters. Falls back to the template if the AI is off, fails, runs long or sounds stiff. */
export async function draftLinkedInNote(input: NoteInput): Promise<{ note: string; ai: boolean }> {
  const template = templateNote(input);
  if (!isLlmConfigured()) return { note: template, ai: false };
  try {
    const { note } = await askJson(
      `Write a LinkedIn connection request note from an engineer in India to one person.

${TONE_RULES}

The only facts you may use about the sender: 2+ years of hands-on experience; they ${background(`${input.role} ${input.context}`, input.lead)}; ${AVAILABILITY_LINE}
${input.lead ? "There is no job listing: this is a first hello to someone at a company they like, so do not mention applying to a role. `context` says what the company builds." : ""}
Return {"note": string}. Hard limit: ${NOTE_LIMIT} characters including spaces. Three or four short sentences:
1. Start naturally, like "Hi <first name>, saw what you're building at <company>." or "Hi <first name>, came across <company>'s work on <focus>." Use their first name only if one is given.
2. The 2+ years and the one project, in plain words.
3. That they are available immediately in January, if it fits.
4. End with one casual question: "${CHAT}" or "${REPO}"
No links. Never claim customers, employers or revenue.`,
      input,
      z.object({ note: z.string().trim().min(40) }),
    );
    const clean = note.replace(/\s+/g, " ").trim();
    // A note that had to be cut would read badly, and a stiff one defeats the point: both use the template instead.
    return clean.length <= NOTE_LIMIT && !soundsStiff(clean) ? { note: clean, ai: true } : { note: template, ai: false };
  } catch (error) {
    log.warn("linkedin.ai_failed_using_template", { error: (error as Error).message });
    return { note: template, ai: false };
  }
}
