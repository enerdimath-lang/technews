import { z } from "zod";
import { askJson, isLlmConfigured } from "@/integrations/llm";
import { EMAIL_WORD_LIMIT, LINKEDIN_NOTE_LIMIT, RETAINER_AFTER_DAYS, wordCount, type RegionKey, type TrackKey } from "@/modules/outreach/constants";
import { pickProject, type ProjectKey } from "@/modules/portfolio/projects";
import { log } from "@/modules/shared/logger";
import { BANNED_PHRASES, longSentences, soundsStiff } from "@/modules/shared/tone";

export type CopyInput = {
  companyName: string;
  /** The company's bare domain, e.g. "acme.com". */
  domain: string;
  targetTrack: TrackKey;
  region: RegionKey;
  roleTitle: string;
  daysOpen: number | null;
  /** A real finding about their site, or null. The pitch never invents one. */
  siteAuditInsight: string | null;
  contactName: string;
};

export type EmailDraft = { stepNumber: 1 | 2 | 3; subjectLine: string; emailBody: string };
export type DraftSet = { emails: [EmailDraft, EmailDraft, EmailDraft]; linkedinConnectionNote: string; linkedinFollowupDm: string };

/** The hours you are online for each region, and the currency you invoice in. One line answers "how would working with someone in India go?". */
const OVERLAP: Record<RegionKey, { hours: string; currency: string }> = {
  US: { hours: "9 AM–1 PM EST", currency: "USD" },
  UK: { hours: "2 PM–6 PM GMT", currency: "GBP" },
  EU: { hours: "3 PM–7 PM CET", currency: "EUR" },
  GLOBAL: { hours: "9 AM–1 PM EST / 2 PM–6 PM GMT", currency: "USD/GBP" },
};
export const frictionLine = (region: RegionKey) => `I'm in India, online ${OVERLAP[region].hours}, with easy ${OVERLAP[region].currency} invoicing via Wise or Deel.`;

/** One proof-of-work line per project. Same rule as the portfolio: only what the repositories show, so no customers, revenue or volume claims. */
export const PROOF: Record<ProjectKey, string> = {
  quotering: "I built QuoteRing: APIs, webhooks and AI steps across 7 vendors.",
  "mobius-mailer": "I built Mobius Mailer, an email platform on KumoMTA.",
  "seo-platform": "I built an SEO automation platform with GSC/GA4 pipelines and crawl audits.",
};

const TRIAL_ASK = "Open to a 10-min chat, or a paid 1-week trial?";
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const hi = (name: string) => (firstName(name) ? `Hi ${firstName(name)},` : "Hi there,");
/** "Senior Forward Deployed Engineer - Remote (US)" becomes "Senior Forward Deployed Engineer". */
const cleanRole = (title: string) => title.split(/\s[–—|-]\s|\(|,/)[0]!.trim().split(/\s+/).slice(0, 6).join(" ");
/** The finding as one sentence that ends with a full stop, or "" when it is missing or too long to fit a short email. */
function tip(insight: string | null) {
  const text = (insight ?? "").replace(/\s+/g, " ").trim();
  if (!text || wordCount(text) > 26) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** True when the pitch should offer part-time cover: the retainer track, or a role nobody has filled for a month. */
export const wantsRetainer = (input: Pick<CopyInput, "targetTrack" | "daysOpen">) => input.targetTrack === "startup_retainer" || (input.targetTrack !== "agency_whitelabel" && (input.daysOpen ?? 0) >= RETAINER_AFTER_DAYS);

/** The first version that fits, so a long company or role name drops the least important sentence and never cuts one in half. */
const firstFitting = (versions: string[][], fits: (text: string) => boolean) => {
  const texts = versions.map((parts) => parts.filter(Boolean).join(" "));
  return texts.find(fits) ?? texts[texts.length - 1]!;
};
const fitsEmail = (text: string) => wordCount(text) < EMAIL_WORD_LIMIT;
const fitsNote = (text: string) => text.length <= LINKEDIN_NOTE_LIMIT;

/**
 * The three emails and the LinkedIn note with no AI. Written the way one engineer would
 * text a helpful tip to a founder: short words, short sentences, one clear offer.
 */
export function templateDrafts(input: CopyInput): DraftSet {
  const { companyName: company, domain, region } = input;
  const hello = hi(input.contactName);
  const role = cleanRole(input.roleTitle);
  const finding = tip(input.siteAuditInsight);
  const quickTip = finding && `Quick tip: ${finding}`;
  const agency = input.targetTrack === "agency_whitelabel";
  const retainer = wantsRetainer(input);
  const proof = PROOF[pickProject(`${input.roleTitle} ${input.siteAuditInsight ?? ""}`).key];
  const friction = frictionLine(region);

  const opener = agency ? `${hello} quick idea for ${company}.`
    : retainer && role ? `${hello} saw the ${role} role at ${company} is still open.`
      : role ? `${hello} saw the ${role} role at ${company}.` : `${hello} saw you're hiring at ${company}.`;
  const shortOpener = agency ? opener : `${hello} saw you're hiring at ${company}.`;
  const offer = agency ? "I do white-label dev and AI automation work. You take on more client projects without a full-time hire."
    : retainer ? "I can cover it part-time, 15–20 hrs a week, while you hire." : "";
  const ask = retainer && !agency ? "Open to a paid 1-week trial first?" : TRIAL_ASK;

  const first = firstFitting([
    [opener, quickTip, offer, proof, friction, ask],
    [opener, quickTip, offer, friction, ask],
    [shortOpener, quickTip, offer, friction, ask],
    [shortOpener, offer, friction, ask],
    [shortOpener, offer || proof, ask],
  ], fitsEmail);

  const second = firstFitting([
    [hello, "bumping my last note.", finding ? `Happy to send a short list of fixes for ${domain} first, no strings.` : "Happy to send a short plan for how I'd start, no strings.", agency ? "I can take one small project white-label as a test." : "If part-time suits you better, I can do a paid 1-week trial.", "Worth a 10-min chat?"],
    [hello, "bumping my last note.", "Worth a 10-min chat, or a paid 1-week trial?"],
  ], fitsEmail);

  const third = firstFitting([
    [hello, "last note from me.", agency ? "When your team is full, I can take dev and AI automation work white-label, under your brand. Monthly retainer or per project." : "If a full-time hire is slow, I can work part-time: 15–20 hrs a week on a monthly retainer.", "We can start with a paid 1-week trial.", friction, "Should I send details, or close this out?"],
    [hello, "last note from me.", agency ? "I can take overflow dev work white-label, on a monthly retainer." : "I can work part-time, 15–20 hrs a week, on a monthly retainer.", "We can start with a paid 1-week trial.", "Should I send details, or close this out?"],
  ], fitsEmail);

  const subject = (agency ? "white-label dev overflow" : finding ? `quick tip for ${domain}` : retainer ? "part-time help while you hire" : role ? `${role} role` : `hiring at ${company}`).toLowerCase();

  const build = agency ? "I take on white-label dev and AI automation work." : "I build AI automation and email systems.";
  const linkedinConnectionNote = firstFitting([
    [agency ? `${hello} came across ${company}.` : opener, finding ? `One thing I noticed: ${finding}` : build, finding && "Happy to share the fix.", "Glad to connect."],
    [agency ? `${hello} came across ${company}.` : opener, build, finding && "I had one small tip for your site.", "Glad to connect."],
    [agency ? `${hello} came across ${company}.` : shortOpener, build, "Glad to connect."],
    [hello, build, "Glad to connect."],
  ], fitsNote);

  const thanks = firstName(input.contactName) ? `Thanks for connecting, ${firstName(input.contactName)}.` : "Thanks for connecting.";
  const linkedinFollowupDm = [thanks, finding ? `The tip I mentioned: ${finding}` : "", "I sent a short email too.", agency ? "If you ever have overflow dev work, I can take it white-label." : "If it helps, I'm open to a 10-min chat or a paid 1-week trial.", "No rush."].filter(Boolean).join(" ");

  return {
    emails: [
      { stepNumber: 1, subjectLine: subject, emailBody: first },
      { stepNumber: 2, subjectLine: `re: ${subject}`, emailBody: second },
      { stepNumber: 3, subjectLine: agency ? "overflow help, last note" : "part-time option, last note", emailBody: third },
    ],
    linkedinConnectionNote,
    linkedinFollowupDm,
  };
}

/** Longest sentence an email may hold. Grade 6 writing keeps sentences short; the timezone line is the longest one allowed. */
const MAX_SENTENCE_WORDS = 22;

/** Everything wrong with one email, in words the dashboard can show. Empty means it may be sent. */
export function emailProblems(subjectLine: string, emailBody: string): string[] {
  const problems: string[] = [];
  const words = wordCount(emailBody);
  if (!emailBody.trim()) problems.push("The email is empty.");
  if (words >= EMAIL_WORD_LIMIT) problems.push(`The email has ${words} words. Keep it under ${EMAIL_WORD_LIMIT}.`);
  if (soundsStiff(`${subjectLine} ${emailBody}`)) problems.push(`It uses a stock phrase (${BANNED_PHRASES.filter((p) => `${subjectLine} ${emailBody}`.toLowerCase().includes(p.toLowerCase())).map((p) => `"${p}"`).join(", ")}).`);
  if (/<\/?[a-z][^>]*>|\*\*|\[[^\]]+\]\([^)]+\)/i.test(emailBody)) problems.push("Plain text only: no HTML or markdown.");
  if (/\[[^\]]*\]|\{\{[^}]*\}\}|<[A-Z_ ]+>/.test(`${subjectLine} ${emailBody}`)) problems.push("It still has a placeholder in brackets.");
  if (!subjectLine.trim()) problems.push("Add a subject line.");
  if (subjectLine.length > 80) problems.push("The subject line is longer than 80 characters.");
  if (longSentences(emailBody, MAX_SENTENCE_WORDS).length) problems.push(`A sentence runs past ${MAX_SENTENCE_WORDS} words. Split it.`);
  return problems;
}

export const noteProblems = (note: string) => [
  ...(note.length > LINKEDIN_NOTE_LIMIT ? [`The LinkedIn note has ${note.length} characters. Keep it to ${LINKEDIN_NOTE_LIMIT}.`] : []),
  ...(soundsStiff(note) ? ["The LinkedIn note uses a stock phrase."] : []),
];

/** The first and last emails must carry the low-risk offer: part-time or a paid trial week. */
const hasOffer = (text: string) => /\b(trial|part[- ]time|retainer|white[- ]label)\b/i.test(text);

export function draftSetProblems(set: DraftSet): string[] {
  return [
    ...set.emails.flatMap((e) => emailProblems(e.subjectLine, e.emailBody).map((p) => `Email ${e.stepNumber}: ${p}`)),
    ...noteProblems(set.linkedinConnectionNote),
    ...([set.emails[0], set.emails[2]].some((e) => !hasOffer(e.emailBody)) ? ["Emails 1 and 3 must offer part-time work or a paid 1-week trial."] : []),
  ];
}

/** Subjects are lower case and casual, the way a person types a quick email. */
export const casualSubject = (subject: string) => subject.replace(/\s+/g, " ").trim().toLowerCase().replace(/[.!]+$/, "");

/** The copywriting rules, word for word what the AI is told. Templates and the approval screen enforce the same limits. */
export const COPY_RULES = `Write all email and LinkedIn drafts in plain, conversational, human English at a Grade 6 reading level.
Sound like one engineer texting a helpful tip to a founder. Short words. Short sentences, under 15 words where you can. Contractions are fine.
Never use robotic AI clichés: ${BANNED_PHRASES.map((p) => `"${p}"`).join(", ")}, "thrilled to apply", "I wanted to reach out", "game-changer", "cutting-edge", "seamless".
No flattery, no buzzwords, no emojis, no hashtags, no exclamation marks, no bullet lists, no sign-off, no placeholders in brackets.
Every email is plain text and has fewer than ${EMAIL_WORD_LIMIT} words. Aim for 50 to 65.
Subject lines are lower case, casual, and at most 6 words.`;

const aiEmail = z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(40).max(900) });
const aiSchema = z.object({ step1: aiEmail, step2: aiEmail, step3: aiEmail, linkedinNote: z.string().trim().min(30).max(400), linkedinDm: z.string().trim().min(30).max(700) });

/**
 * The drafts for one company. With an AI key the model writes them from the same facts the
 * template uses; anything that breaks a rule (too long, a cliché, a missing offer) is thrown
 * away and the template is used, so a bad draft can never reach the approval queue.
 */
export async function writeDrafts(input: CopyInput): Promise<DraftSet & { ai: boolean }> {
  const template = templateDrafts(input);
  if (!isLlmConfigured()) return { ...template, ai: false };
  const agency = input.targetTrack === "agency_whitelabel";
  const retainer = wantsRetainer(input);
  const finding = tip(input.siteAuditInsight);
  try {
    const out = await askJson(
      `Write a 3-email outreach sequence and a LinkedIn note from one engineer in India to ${agency ? "the owner of a small agency" : "a startup founder or CTO"}.

${COPY_RULES}

The only facts you may state about the sender:
- ${PROOF[pickProject(`${input.roleTitle} ${input.siteAuditInsight ?? ""}`).key]} Never claim customers, employers, revenue, traffic or volume.
- ${frictionLine(input.region)} Use this line once in step1, close to these words.
${finding ? `The one finding about their site (state it plainly, do not exaggerate it): ${finding}` : "There is no finding about their site. Do not invent one."}

Return {"step1":{"subject","body"},"step2":{"subject","body"},"step3":{"subject","body"},"linkedinNote","linkedinDm"}.
step1: ${agency ? "offer white-label dev and AI automation overflow, so the agency can take on more client projects without a full-time hire" : retainer ? "the role has been open a while, so offer to cover it part-time, 15-20 hrs a week, while they hire" : "mention the role, give the finding as a quick tip if there is one, add the one proof line"}. End with a 10-min chat or a paid 1-week trial.
step2 (sent 3 days later): a two or three sentence bump. Offer something small and free first${finding ? `, such as a short list of fixes for ${input.domain}` : ""}.
step3 (sent 7 days later): the last note. Offer ${agency ? "white-label overflow work on a monthly retainer or per project" : "part-time work, 15-20 hrs a week on a monthly retainer"}, starting with a paid 1-week trial. Ask whether to send details or close it out.
linkedinNote: at most ${LINKEDIN_NOTE_LIMIT} characters. Friendly, one specific observation, no sales pitch, no links.
linkedinDm: two to four sentences for after they accept. No pressure.
Use the contact's first name only if one is given; otherwise start with "Hi there,".`,
      { company: input.companyName, domain: input.domain, role: input.roleTitle, daysRoleHasBeenOpen: input.daysOpen, contactFirstName: firstName(input.contactName) || null },
      aiSchema,
    );
    const set: DraftSet = {
      emails: [
        { stepNumber: 1, subjectLine: casualSubject(out.step1.subject), emailBody: out.step1.body },
        { stepNumber: 2, subjectLine: casualSubject(out.step2.subject), emailBody: out.step2.body },
        { stepNumber: 3, subjectLine: casualSubject(out.step3.subject), emailBody: out.step3.body },
      ],
      linkedinConnectionNote: out.linkedinNote.replace(/\s+/g, " "),
      linkedinFollowupDm: out.linkedinDm,
    };
    const problems = draftSetProblems(set);
    if (!problems.length) return { ...set, ai: true };
    log.warn("outreach.ai_draft_rejected_using_template", { company: input.companyName, problems });
  } catch (error) {
    log.warn("outreach.ai_failed_using_template", { company: input.companyName, error: (error as Error).message });
  }
  return { ...template, ai: false };
}
