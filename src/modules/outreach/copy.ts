import { z } from "zod";
import { askJson, isLlmConfigured } from "@/integrations/llm";
import { EMAIL_SIGN_OFF, EMAIL_WORD_MAX, EMAIL_WORD_MIN, emailCore, hasSignOff, isGreeting, LINKEDIN_NOTE_LIMIT, RETAINER_AFTER_DAYS, wordCount, type RegionKey, type TrackKey } from "@/modules/outreach/constants";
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
  /** The contact's full name, or "" for a shared inbox such as careers@. */
  contactName: string;
  /** True when the address is an inbox several people read (careers@, hello@). The emails then greet the team; the LinkedIn note still greets the person. */
  sharedInbox?: boolean;
  /** True when the contact has no email address, so they are reached on LinkedIn only and the DM must not mention an email. */
  noEmail?: boolean;
  /** What the company does, when it is known. Decides whether an SEO or AI-search company gets the overflow pitch. */
  about?: string | null;
};

export type EmailDraft = { stepNumber: 1 | 2 | 3; subjectLine: string; emailBody: string };
export type DraftSet = { emails: [EmailDraft, EmailDraft, EmailDraft]; linkedinConnectionNote: string; linkedinFollowupDm: string };

/** The hours you are online for each region, and the currency you invoice in. */
const OVERLAP: Record<RegionKey, { hours: string; currency: string }> = {
  US: { hours: "9 AM–1 PM EST", currency: "USD" },
  UK: { hours: "2 PM–6 PM GMT", currency: "GBP" },
  EU: { hours: "3 PM–7 PM CET", currency: "EUR" },
  GLOBAL: { hours: "9 AM–1 PM EST / 2 PM–6 PM GMT", currency: "USD/GBP" },
};
/** One line that answers "how would working with someone in India go?": the overlap hours and how invoicing works. */
export const frictionLine = (region: RegionKey) => `I'm based in India and available ${OVERLAP[region].hours}, with ${OVERLAP[region].currency} invoicing through Wise or Deel.`;

/**
 * What the sender may say about their own work, one line per pitch. Same rule as the portfolio:
 * only what the repositories show, so no customers, employers, revenue or volume.
 */
export const SKILLS = {
  hiring: "I've worked on backend APIs, webhooks, and AI-powered automation, including integrations across multiple vendors.",
  email_finding: "I work on email infrastructure and deliverability, including SPF, DKIM, DMARC, and KumoMTA.",
  overflow: "I build SEO automation, AI visibility tracking, and backend workflow integrations.",
} as const;
export type PitchTrack = keyof typeof SKILLS;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";
/** "Hestus, Inc." is greeted as "Hestus team". */
const shortCompany = (company: string) => company.trim().replace(/,?\s+(inc|llc|ltd|limited|corp|corporation|co|gmbh|pty|plc)\.?$/i, "") || company.trim();
/** "Hi Hanbo," for a person. An inbox such as careers@ has no name, so the team is greeted: "Hi Acme team,". */
export const greeting = (contactName: string, companyName: string) => (firstName(contactName) ? `Hi ${firstName(contactName)},` : `Hi ${shortCompany(companyName)} team,`);

/** Greeting, paragraphs, sign-off: the shape of every email. */
export const composeEmail = (hello: string, paragraphs: string[]) => [hello, ...paragraphs.map((p) => p.trim()).filter(Boolean), EMAIL_SIGN_OFF].join("\n\n");

/** "Senior Forward Deployed Engineer - Remote (US)" becomes "Senior Forward Deployed Engineer". */
const cleanRole = (title: string) => title.split(/\s[–—|-]\s|\(|,/)[0]!.trim().split(/\s+/).slice(0, 6).join(" ");

/** True when the pitch should offer part-time cover: the retainer track, or a role nobody has filled for a month. */
export const wantsRetainer = (input: Pick<CopyInput, "targetTrack" | "daysOpen">) => input.targetTrack === "startup_retainer" || (input.targetTrack !== "agency_whitelabel" && (input.daysOpen ?? 0) >= RETAINER_AFTER_DAYS);

export type EmailFinding = "dmarc_none" | "dmarc_missing" | "spf_missing";

/** The email-authentication finding in a site check, if that is what it found. Other findings (a slow page, a missing description) are not one. */
export function emailFinding(insight: string | null): EmailFinding | null {
  const text = insight ?? "";
  if (/DMARC policy is (?:"none"|p=none)/i.test(text)) return "dmarc_none";
  if (/no DMARC record/i.test(text)) return "dmarc_missing";
  if (/no SPF record/i.test(text)) return "spf_missing";
  return null;
}

/**
 * The finding in two short sentences: what the record says, then what that means. Nothing more
 * is claimed. p=none is monitoring mode; it does not show that forged mail is being delivered.
 */
const FINDING_TEXT: Record<EmailFinding, (domain: string) => [string, string]> = {
  dmarc_none: (domain) => [`${domain}'s DMARC policy is set to p=none.`, "That is monitoring mode: it does not ask receiving servers to reject unauthenticated email."],
  dmarc_missing: (domain) => [`${domain} has no DMARC record.`, "Without one, receiving servers get no policy for mail that fails SPF or DKIM checks."],
  spf_missing: (domain) => [`${domain} has no SPF record.`, "Without one, receiving servers cannot check which servers may send mail for the domain."],
};

/** Companies whose own product is SEO, AI search visibility or marketing automation. */
const SEO_OR_AI_SEARCH_COMPANY = /\b(ai (search )?visibility|ai search|generative engine optimi[sz]ation|answer engine|geo (tracking|platform|tool)|seo (platform|tool|software|agency|automation|company)|search (visibility|marketing)|marketing (agency|automation))\b/i;

/**
 * Which of the three pitches a company gets.
 * - overflow: an agency, pitched for white-label work.
 * - email_finding: the site check found a DMARC or SPF problem, so the email leads with it.
 * - overflow again: a company that sells SEO or AI-search products.
 * - hiring: everyone else, pitched for the open role.
 */
export function pitchTrack(input: Pick<CopyInput, "targetTrack" | "siteAuditInsight" | "about" | "roleTitle">): PitchTrack {
  if (input.targetTrack === "agency_whitelabel") return "overflow";
  if (emailFinding(input.siteAuditInsight)) return "email_finding";
  return SEO_OR_AI_SEARCH_COMPANY.test(input.about ?? "") ? "overflow" : "hiring";
}

/** Longest sentence an email may hold. Short sentences read like a person wrote them. */
const MAX_SENTENCE_WORDS = 22;

const coreWords = (paragraphs: string[]) => wordCount(paragraphs.join(" "));
const fitsEmail = (paragraphs: string[]) => coreWords(paragraphs) >= EMAIL_WORD_MIN && coreWords(paragraphs) <= EMAIL_WORD_MAX && !longSentences(paragraphs.join("\n"), MAX_SENTENCE_WORDS).length;
/** The first version inside the word and sentence limits, so a long company or role name drops the least important sentence and never cuts one in half. */
const firstFitting = (versions: string[][]) => (versions.find(fitsEmail) ?? versions[versions.length - 1]!).filter(Boolean);
const firstNote = (versions: string[][]) => {
  const texts = versions.map((parts) => parts.filter(Boolean).join(" "));
  return texts.find((text) => text.length <= LINKEDIN_NOTE_LIMIT) ?? texts[texts.length - 1]!;
};

/**
 * The three emails and the LinkedIn note with no AI. Every email is a greeting by first name,
 * 40 to 65 words in short paragraphs, and a sign-off, the way one person writes to another.
 */
export function templateDrafts(input: CopyInput): DraftSet {
  const { domain, region } = input;
  const company = shortCompany(input.companyName);
  // An email to a shared inbox greets the team. The LinkedIn note always greets the person (see connectionNote).
  const emailHello = greeting(input.sharedInbox ? "" : input.contactName, input.companyName);
  const role = cleanRole(input.roleTitle);
  const track = pitchTrack(input);
  const overflow = track === "overflow";
  const retainer = !overflow && wantsRetainer(input);
  const finding = emailFinding(input.siteAuditInsight);
  const { hours, currency } = OVERLAP[region];

  let subject: string;
  let first: string[];
  if (track === "email_finding" && finding) {
    const [what, meaning] = FINDING_TEXT[finding](domain);
    subject = `Quick tip for ${domain}`;
    first = firstFitting([
      [`I noticed ${what} ${meaning}`, SKILLS.email_finding, frictionLine(region), "Would you be open to a quick 10-minute chat?"],
      // Two time zones make the line long, so the invoicing part gives way before the hours do.
      [`I noticed ${what} ${meaning}`, SKILLS.email_finding, `I'm based in India and available ${hours}.`, "Would you be open to a quick 10-minute chat?"],
      [`I noticed ${what} ${meaning}`, SKILLS.email_finding, "Would you be open to a quick 10-minute chat?"],
    ]);
  } else if (overflow) {
    const long = `Overflow engineering & SEO automation for ${company}`;
    subject = long.length <= 80 ? long : "Overflow engineering & SEO automation";
    const ask = "Open to a quick 10-minute chat about white-label overflow work or a 15–20 hr/week retainer?";
    first = firstFitting([
      [`I came across ${company}. ${SKILLS.overflow}`, `I'm based in India with live overlap ${hours}, and handle ${currency} billing via Wise or Deel.`, ask],
      [`I came across ${company}. ${SKILLS.overflow}`, `I'm based in India with live overlap ${hours}. I handle ${currency} billing via Wise or Deel.`, ask],
      [`I came across ${company}. ${SKILLS.overflow}`, frictionLine(region), ask],
    ]);
  } else {
    subject = role ? `${role} role` : `Engineering at ${company}`;
    const opener = retainer && role ? `I saw the ${role} role at ${company} is still open.` : role ? `I saw the ${role} opening at ${company}.` : `I saw that ${company} is hiring engineers.`;
    const cover = retainer ? "I can cover it part-time, 15–20 hours a week, while you hire." : "";
    const ask = "Would you be open to a 10-minute conversation or a paid 1-week trial?";
    const availability = `I'm based in India and available ${hours}. I can also work with ${currency} payments through Wise or Deel.`;
    first = firstFitting([
      [`${opener} ${SKILLS.hiring}`, cover, availability, ask],
      [`${opener} ${SKILLS.hiring}`, cover, frictionLine(region), ask],
      // With the part-time offer in, a shorter question keeps the email inside the limit.
      ...(cover ? [[`${opener} ${SKILLS.hiring}`, cover, frictionLine(region), "Open to a paid 1-week trial first?"]] : []),
      [`${opener} ${SKILLS.hiring}`, frictionLine(region), ask],
      [`I saw that ${company} is hiring engineers. ${SKILLS.hiring}`, frictionLine(region), ask],
    ]);
  }

  const hasInsight = Boolean((input.siteAuditInsight ?? "").trim());
  const second = [
    "Following up on my note from earlier this week.",
    hasInsight ? `I can send a short list of fixes for ${domain} first, with no strings attached.` : "I can send a short plan for how I would start, with no strings attached.",
    overflow ? "I can also take one small project white-label as a test." : "If part-time suits you better, I can start with a paid 1-week trial.",
    "Would a 10-minute chat this week or next work for you?",
  ];
  const third = [
    "This is my last note, so I will keep it short.",
    overflow ? "When your team is full, I can take engineering and automation work white-label, under your brand." : "If a full-time hire is taking a while, I can work part-time, 15–20 hours a week, on a monthly retainer.",
    "We can start with a paid 1-week trial.",
    "Should I send details, or close this out?",
  ];

  const short = finding ? FINDING_TEXT[finding](domain)[0] : "";
  const linkedinConnectionNote = connectionNote(track, finding, input.contactName, company);
  const thanks = firstName(input.contactName) ? `Thanks for connecting, ${firstName(input.contactName)}.` : "Thanks for connecting.";
  const linkedinFollowupDm = [thanks, short ? `The tip I mentioned: ${short}` : "", input.noEmail ? "" : "I sent a short email too.", overflow ? "If you ever have overflow engineering work, I can take it white-label." : "If it helps, I'm open to a 10-minute chat or a paid 1-week trial.", "No rush."].filter(Boolean).join(" ");

  return {
    emails: [
      { stepNumber: 1, subjectLine: subject, emailBody: composeEmail(emailHello, first) },
      { stepNumber: 2, subjectLine: `Re: ${subject}`, emailBody: composeEmail(emailHello, second) },
      { stepNumber: 3, subjectLine: overflow ? "Overflow engineering, last note" : "Part-time option, last note", emailBody: composeEmail(emailHello, third) },
    ],
    linkedinConnectionNote,
    linkedinFollowupDm,
  };
}

/** What the note says about the record, with the company's name. The same facts as the email, in fewer words. */
const NOTE_FINDING: Record<EmailFinding, (company: string) => string> = {
  dmarc_none: (company) => `I noticed ${company}'s DMARC policy is set to p=none.`,
  dmarc_missing: (company) => `I noticed ${company} has no DMARC record.`,
  spf_missing: (company) => `I noticed ${company} has no SPF record.`,
};

/**
 * The LinkedIn connection note. Its only job is to earn the connection, so it carries no job
 * pitch, no offer and no link. A long company name drops a sentence to stay inside the limit.
 */
export function connectionNote(track: PitchTrack, finding: EmailFinding | null, contactName: string, companyName: string): string {
  const company = shortCompany(companyName);
  // LinkedIn always goes to one person. Without a name the note says "Hi there,".
  const hi = firstName(contactName) ? `Hi ${firstName(contactName)},` : "Hi there,";
  if (track === "email_finding" && finding) {
    return firstNote([
      [hi, NOTE_FINDING[finding](company), "I work on email infrastructure and deliverability.", "Happy to share a quick suggestion.", "Glad to connect!"],
      [hi, NOTE_FINDING[finding](company), "I work on email infrastructure and deliverability.", "Glad to connect!"],
      [hi, "I work on email infrastructure and deliverability.", "Glad to connect!"],
    ]);
  }
  if (track === "overflow") {
    return firstNote([
      [hi, `came across ${company} and love what your team is building in AI and growth.`, "Would be glad to connect!"],
      [hi, "came across your team's work in AI and growth.", "Would be glad to connect!"],
    ]);
  }
  return firstNote([
    [hi, `I saw ${company} is hiring engineers.`, "I build backend APIs, integrations, and AI automation workflows.", "Would be glad to connect and learn more about your team!"],
    [hi, `I saw ${company} is hiring engineers.`, "I build backend APIs, integrations, and AI automation workflows.", "Would be glad to connect!"],
    [hi, "I build backend APIs, integrations, and AI automation workflows.", "Would be glad to connect!"],
  ]);
}

/** Wording that overstates what a DNS record proves. p=none or a missing record does not show that forged mail arrives. */
const OVERSTATED = /\b(fake|spoofed|forged|phishing) (e-?mails?|messages?|mail)\b[^.?!\n]{0,40}\b(get|gets|getting|go|goes|land|lands|are|is|still)\b|\banyone can (send|spoof)\b|\byour (e-?mails?|messages?) (are|is) (going|landing) (to|in) spam\b/i;

/** Everything wrong with one email, in words the dashboard can show. Empty means it may be sent. */
export function emailProblems(subjectLine: string, emailBody: string): string[] {
  const problems: string[] = [];
  const whole = `${subjectLine} ${emailBody}`;
  const core = emailCore(emailBody);
  const words = wordCount(core);
  if (!emailBody.trim()) problems.push("The email is empty.");
  if (!isGreeting(emailBody.trim().split(/\r?\n/)[0] ?? "")) problems.push('Start with a greeting on its own line, such as "Hi Sam," or "Hi Acme team,".');
  if (!hasSignOff(emailBody)) problems.push(`End with "Best," and "${EMAIL_SIGN_OFF.split("\n")[1]}" on the last two lines.`);
  if (words > EMAIL_WORD_MAX) problems.push(`The email has ${words} words between the greeting and the sign-off. Keep it to ${EMAIL_WORD_MAX}.`);
  else if (words < EMAIL_WORD_MIN) problems.push(`The email has ${words} words between the greeting and the sign-off. Write at least ${EMAIL_WORD_MIN}.`);
  if (soundsStiff(whole)) problems.push(`It uses a stock phrase (${BANNED_PHRASES.filter((p) => whole.toLowerCase().includes(p.toLowerCase())).map((p) => `"${p}"`).join(", ")}).`);
  if (OVERSTATED.test(emailBody)) problems.push("It overstates a finding. Say what the record shows, not that forged or spam mail is getting through.");
  if (/<\/?[a-z][^>]*>|\*\*|\[[^\]]+\]\([^)]+\)/i.test(emailBody)) problems.push("Plain text only: no HTML or markdown.");
  if (/\[[^\]]*\]|\{\{[^}]*\}\}|<[A-Z_ ]+>/.test(whole)) problems.push("It still has a placeholder in brackets.");
  if (!subjectLine.trim()) problems.push("Add a subject line.");
  if (subjectLine.length > 80) problems.push("The subject line is longer than 80 characters.");
  if (longSentences(core, MAX_SENTENCE_WORDS).length) problems.push(`A sentence runs past ${MAX_SENTENCE_WORDS} words. Split it.`);
  return problems;
}

export const noteProblems = (note: string) => [
  ...(note.length > LINKEDIN_NOTE_LIMIT ? [`The LinkedIn note has ${note.length} characters. Keep it to ${LINKEDIN_NOTE_LIMIT}.`] : []),
  ...(soundsStiff(note) ? ["The LinkedIn note uses a stock phrase."] : []),
];

/** The last email must carry the low-risk offer: part-time, white-label, or a paid trial week. */
const hasOffer = (text: string) => /\b(trial|part[- ]time|retainer|white[- ]label)\b/i.test(text);

export function draftSetProblems(set: DraftSet): string[] {
  return [
    ...set.emails.flatMap((e) => emailProblems(e.subjectLine, e.emailBody).map((p) => `Email ${e.stepNumber}: ${p}`)),
    ...noteProblems(set.linkedinConnectionNote),
    ...(hasOffer(set.emails[2].emailBody) ? [] : ["Email 3 must offer part-time work, white-label work or a paid 1-week trial."]),
  ];
}

/** A subject as a person types it: one line, no trailing full stop or exclamation mark. */
export const tidySubject = (subject: string) => subject.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");

/** The copywriting rules, word for word what the AI is told. Templates and the approval screen enforce the same limits. */
export const COPY_RULES = `Write the way one engineer writes a short, polite email to another person. Plain, conversational English.
Short sentences, never over ${MAX_SENTENCE_WORDS} words. Contractions are fine.
Never use robotic AI clichés: ${BANNED_PHRASES.map((p) => `"${p}"`).join(", ")}, "thrilled to apply", "I wanted to reach out", "game-changer", "cutting-edge", "seamless".
No flattery, no buzzwords, no emojis, no hashtags, no exclamation marks, no bullet lists, no placeholders in brackets.
Each email body has between ${EMAIL_WORD_MIN} and ${EMAIL_WORD_MAX} words, as two to four short paragraphs separated by a blank line.
Do not write the greeting or the sign-off: "Hi <first name>," and "Best," with the sender's name are added for you.
State a technical finding exactly as given. Never say that fake, spoofed or spam email is getting through.`;

const aiEmail = z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(120).max(900) });
const aiSchema = z.object({ step1: aiEmail, step2: aiEmail, step3: aiEmail, linkedinNote: z.string().trim().min(30).max(400), linkedinDm: z.string().trim().min(30).max(700) });

/** A model sometimes adds the greeting or sign-off anyway. They are taken off, then put back in the one fixed form. */
const paragraphsOf = (body: string) => emailCore(body.replace(/^\s*(hi|hello|hey)\b[^\n]{0,80},\s*\n/i, "").replace(/\n\s*(best|regards|thanks|cheers)[^\n]{0,20},?\s*\n[^\n]{0,40}\s*$/i, "")).split(/\n\s*\n/);

/**
 * The drafts for one company. With an AI key the model writes the paragraphs from the same facts
 * the template uses, and the greeting and sign-off are added here. Anything that breaks a rule
 * (too long, too short, a cliché, an overstated finding) is thrown away and the template is used,
 * so a bad draft can never reach the approval queue.
 */
export async function writeDrafts(input: CopyInput): Promise<DraftSet & { ai: boolean }> {
  const template = templateDrafts(input);
  if (!isLlmConfigured()) return { ...template, ai: false };
  const track = pitchTrack(input);
  const overflow = track === "overflow";
  const retainer = !overflow && wantsRetainer(input);
  const finding = emailFinding(input.siteAuditInsight);
  const hello = greeting(input.sharedInbox ? "" : input.contactName, input.companyName);
  const noteHello = firstName(input.contactName) ? `Hi ${firstName(input.contactName)},` : "Hi there,";
  try {
    const out = await askJson(
      `Write a 3-email outreach sequence and a LinkedIn note from one engineer in India to ${overflow ? "the owner of a small agency or SEO company" : "a startup founder or CTO"}.

${COPY_RULES}

The only facts you may state about the sender:
- ${SKILLS[track]} Never claim customers, employers, revenue, traffic or volume.
- ${frictionLine(input.region)} Use this once in step1, close to these words.
${finding ? `The one finding about their domain, to state in these words and no stronger: ${FINDING_TEXT[finding](input.domain).join(" ")}` : "There is no finding about their email setup. Do not invent one."}

Return {"step1":{"subject","body"},"step2":{"subject","body"},"step3":{"subject","body"},"linkedinNote","linkedinDm"}.
step1: ${track === "email_finding" ? "open with the finding, then the one fact about the sender, then ask for a quick 10-minute chat" : overflow ? "say you came across the company, give the one fact about the sender, and offer white-label overflow engineering or a 15-20 hr/week retainer" : `mention the ${input.roleTitle ? "open role" : "fact that they are hiring engineers"}, give the one fact about the sender${retainer ? ", offer to cover the role part-time, 15-20 hours a week, while they hire" : ""}, and ask for a 10-minute conversation or a paid 1-week trial`}.
step2 (sent 3 days later): a short follow-up that offers something small and free first.
step3 (sent 7 days later): the last note. Offer ${overflow ? "white-label overflow work" : "part-time work, 15-20 hours a week on a monthly retainer"}, starting with a paid 1-week trial. Ask whether to send details or close it out.
Subjects: step1 "${template.emails[0].subjectLine}", step2 "${template.emails[1].subjectLine}", step3 "${template.emails[2].subjectLine}".
linkedinNote: at most ${LINKEDIN_NOTE_LIMIT} characters, starting with "${noteHello}". Friendly, one specific observation, no sales pitch, no links.
linkedinDm: two to four sentences for after they accept. No pressure.`,
      { company: input.companyName, domain: input.domain, role: input.roleTitle || null, daysRoleHasBeenOpen: input.daysOpen },
      aiSchema,
    );
    const set: DraftSet = {
      emails: [
        { stepNumber: 1, subjectLine: tidySubject(out.step1.subject), emailBody: composeEmail(hello, paragraphsOf(out.step1.body)) },
        { stepNumber: 2, subjectLine: tidySubject(out.step2.subject), emailBody: composeEmail(hello, paragraphsOf(out.step2.body)) },
        { stepNumber: 3, subjectLine: tidySubject(out.step3.subject), emailBody: composeEmail(hello, paragraphsOf(out.step3.body)) },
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
