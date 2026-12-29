import assert from "node:assert/strict";
import { test } from "node:test";
import { pickInsight, type AuditFacts } from "@/modules/outreach/audit";
import { EMAIL_SIGN_OFF, EMAIL_WORD_MAX, EMAIL_WORD_MIN, emailCore, LINKEDIN_NOTE_LIMIT, REGION_KEYS, TRACK_KEYS, wordCount } from "@/modules/outreach/constants";
import { connectionNote, COPY_RULES, draftSetProblems, emailFinding, emailProblems, frictionLine, greeting, pitchTrack, SKILLS, templateDrafts, tidySubject, wantsRetainer, type CopyInput } from "@/modules/outreach/copy";
import { longSentences, soundsStiff } from "@/modules/shared/tone";

// The emails must read as if one person wrote them: a greeting by first name, 40 to 65 plain words, a sign-off.

const DMARC_NONE = "acme.com's DMARC policy is p=none: monitoring only, with no request to reject unauthenticated mail.";
const hiring: CopyInput = { companyName: "Acme", domain: "acme.com", targetTrack: "startup_fulltime", region: "US", roleTitle: "Forward Deployed Engineer - Remote (US/EU)", daysOpen: 5, siteAuditInsight: null, contactName: "Sam Lee" };
const finding: CopyInput = { ...hiring, siteAuditInsight: DMARC_NONE };
const agency: CopyInput = { ...hiring, targetTrack: "agency_whitelabel", roleTitle: "" };

const auditFacts = (over: Partial<AuditFacts>): AuditFacts => ({ dmarc: "enforced", spf: "present", page: { hasDescription: true, hasViewport: true, noindex: false, ms: 400 }, ...over });
/** The sentences the site check really produces, so the templates are tested against live wording. */
const INSIGHTS = [
  pickInsight("acme.com", auditFacts({ dmarc: "none" }))!,
  pickInsight("acme.com", auditFacts({ dmarc: "missing" }))!,
  pickInsight("acme.com", auditFacts({ spf: "missing" }))!,
  pickInsight("acme.com", auditFacts({ page: { hasDescription: false, hasViewport: true, noindex: false, ms: 400 } }))!,
  // Sentences saved by the older site check are still in the database.
  'acme.com\'s DMARC policy is "none", so fake emails from your domain still get through.',
  "acme.com has no DMARC record, so anyone can send email that looks like yours.",
  null,
];

const variants: CopyInput[] = [
  ...TRACK_KEYS.flatMap((targetTrack) => REGION_KEYS.flatMap((region) => INSIGHTS.map((siteAuditInsight) => ({ ...hiring, targetTrack, region, siteAuditInsight })))),
  { ...hiring, contactName: "" },
  { ...finding, contactName: "" },
  { ...agency, contactName: "", companyName: "Hestus, Inc." },
  { ...hiring, daysOpen: 45 },
  { ...hiring, daysOpen: 45, region: "GLOBAL" },
  { ...hiring, roleTitle: "" },
  { ...hiring, about: "We build an AI visibility platform that tracks how brands show up in AI search." },
  { ...hiring, companyName: "The Very Long Named International Automation Company GmbH", roleTitle: "Senior Staff Forward Deployed AI Automation Solutions Engineer", region: "GLOBAL", daysOpen: 90 },
  { ...agency, companyName: "The Very Long Named International Search Marketing and Automation Agency of Greater London Ltd", region: "GLOBAL" },
  { ...hiring, siteAuditInsight: "a finding that rambles on ".repeat(12) },
];
const label = (i: CopyInput) => `${i.targetTrack}/${i.region}/${i.companyName}/${i.contactName || "no name"}/${(i.siteAuditInsight ?? "no finding").slice(0, 30)}`;

test("every email starts with Hi, ends with the sign-off, and has 40 to 65 words in between", () => {
  assert.ok(variants.length > 100);
  for (const input of variants) {
    const set = templateDrafts(input);
    assert.deepEqual(draftSetProblems(set), [], label(input));
    for (const email of set.emails) {
      const where = `${label(input)} step ${email.stepNumber}`;
      assert.ok(email.emailBody.startsWith("Hi "), where);
      assert.match(email.emailBody.split("\n")[0]!, /^Hi [^\n]+,$/, where);
      assert.ok(email.emailBody.endsWith("\n\nBest,\nDivya"), where);
      const words = wordCount(emailCore(email.emailBody));
      assert.ok(words >= EMAIL_WORD_MIN && words <= EMAIL_WORD_MAX, `${where}: ${words} words`);
      assert.deepEqual(longSentences(emailCore(email.emailBody), 22), [], where);
      assert.equal(soundsStiff(`${email.subjectLine} ${email.emailBody}`), false, where);
      assert.doesNotMatch(email.emailBody, /!|\bundefined\b|\bnull\b| {2}|\n{3}|\{\{|<[a-z]/, where);
      assert.ok(email.subjectLine.length > 0 && email.subjectLine.length <= 80, `${where}: subject "${email.subjectLine}"`);
    }
    assert.ok(set.linkedinConnectionNote.length <= LINKEDIN_NOTE_LIMIT, `${label(input)}: note is ${set.linkedinConnectionNote.length} characters`);
    assert.doesNotMatch(set.linkedinConnectionNote, /trial|retainer|invoice|\bundefined\b/i, "the LinkedIn note carries no sales pitch");
  }
  assert.equal(EMAIL_SIGN_OFF, "Best,\nDivya");
});

test("a person is greeted by first name only, and a shared inbox by the company's team", () => {
  assert.equal(greeting("Hanbo Xie", "Revion"), "Hi Hanbo,");
  assert.equal(greeting("  Shreyans   Jain ", "Manicule"), "Hi Shreyans,");
  assert.equal(greeting("", "Revion"), "Hi Revion team,");
  assert.equal(greeting("", "Hestus, Inc."), "Hi Hestus team,");
  // An email to careers@ greets the team even when the founder's name is known; the LinkedIn note still greets the founder.
  const shared = templateDrafts({ ...hiring, sharedInbox: true });
  for (const email of shared.emails) assert.ok(email.emailBody.startsWith("Hi Acme team,\n\n"));
  assert.ok(shared.linkedinConnectionNote.startsWith("Hi Sam, "));
  assert.ok(templateDrafts({ ...hiring, contactName: "" }).linkedinConnectionNote.startsWith("Hi there, "), "a LinkedIn note goes to one person, never to a team");
  assert.match(shared.linkedinFollowupDm, /^Thanks for connecting, Sam\./);
  for (const input of [hiring, finding, agency]) {
    for (const email of templateDrafts(input).emails) assert.ok(email.emailBody.startsWith("Hi Sam,\n\n"));
    for (const email of templateDrafts({ ...input, contactName: "" }).emails) assert.ok(email.emailBody.startsWith("Hi Acme team,\n\n"));
  }
});

test("track A, a hiring startup: the role, the engineering work, the overlap hours and a trial", () => {
  const [first] = templateDrafts(hiring).emails;
  assert.equal(first.subjectLine, "Forward Deployed Engineer role");
  assert.equal(first.emailBody, [
    "Hi Sam,",
    "I saw the Forward Deployed Engineer opening at Acme. I've worked on backend APIs, webhooks, and AI-powered automation, including integrations across multiple vendors.",
    "I'm based in India and available 9 AM–1 PM EST. I can also work with USD payments through Wise or Deel.",
    "Would you be open to a 10-minute conversation or a paid 1-week trial?",
    "Best,\nDivya",
  ].join("\n\n"));
  assert.equal(pitchTrack(hiring), "hiring");
  const noRole = templateDrafts({ ...hiring, roleTitle: "" }).emails[0];
  assert.equal(noRole.subjectLine, "Engineering at Acme");
  assert.match(noRole.emailBody, /I saw that Acme is hiring engineers\./);
  // A role open a month or more also gets the part-time offer.
  assert.equal(wantsRetainer({ targetTrack: "startup_fulltime", daysOpen: 29 }), false);
  assert.equal(wantsRetainer({ targetTrack: "startup_fulltime", daysOpen: 30 }), true);
  assert.equal(wantsRetainer({ targetTrack: "startup_retainer", daysOpen: null }), true);
  assert.equal(wantsRetainer({ targetTrack: "agency_whitelabel", daysOpen: 90 }), false);
  assert.match(templateDrafts({ ...hiring, daysOpen: 45 }).emails[0].emailBody, /role at Acme is still open\.[\s\S]*part-time, 15–20 hours a week, while you hire/);
  // The hours and currency follow the company's region.
  assert.match(templateDrafts({ ...hiring, region: "UK" }).emails[0].emailBody, /available 2 PM–6 PM GMT\. I can also work with GBP payments/);
  assert.match(frictionLine("EU"), /3 PM–7 PM CET, with EUR invoicing through Wise or Deel/);
});

test("track B, an email finding: the record is stated exactly, with no claim that forged mail gets through", () => {
  const [first] = templateDrafts(finding).emails;
  assert.equal(pitchTrack(finding), "email_finding");
  assert.equal(first.subjectLine, "Quick tip for acme.com");
  assert.equal(first.emailBody, [
    "Hi Sam,",
    "I noticed acme.com's DMARC policy is set to p=none. That is monitoring mode: it does not ask receiving servers to reject unauthenticated email.",
    "I work on email infrastructure and deliverability, including SPF, DKIM, DMARC, and KumoMTA.",
    "I'm based in India and available 9 AM–1 PM EST, with USD invoicing through Wise or Deel.",
    "Would you be open to a quick 10-minute chat?",
    "Best,\nDivya",
  ].join("\n\n"));
  assert.match(templateDrafts({ ...hiring, siteAuditInsight: INSIGHTS[1]! }).emails[0].emailBody, /I noticed acme\.com has no DMARC record\. Without one, receiving servers get no policy/);
  assert.match(templateDrafts({ ...hiring, siteAuditInsight: INSIGHTS[2]! }).emails[0].emailBody, /I noticed acme\.com has no SPF record\./);
  // Every region keeps the hours line, including the one that names two time zones.
  for (const region of REGION_KEYS) for (const insight of INSIGHTS.slice(0, 3)) assert.match(templateDrafts({ ...hiring, region, siteAuditInsight: insight }).emails[0].emailBody, /I'm based in India and available \d/, `${region}: ${insight}`);
  assert.equal(emailFinding(INSIGHTS[0]!), "dmarc_none");
  assert.equal(emailFinding(INSIGHTS[4]!), "dmarc_none", "a sentence saved by the older check is still recognised");
  assert.equal(emailFinding(INSIGHTS[3]!), null, "a missing meta description is not an email finding");
  assert.equal(emailFinding(null), null);
  // No template, for any finding old or new, repeats the old overstated wording.
  for (const input of variants) {
    const set = templateDrafts(input);
    const everything = [...set.emails.map((e) => e.emailBody), set.linkedinConnectionNote, set.linkedinFollowupDm].join("\n");
    assert.doesNotMatch(everything, /fake e-?mails?|spoof|anyone can send|get(s)? through|land in spam|looks like yours/i, label(input));
  }
  // Without a finding nothing is invented.
  const none = templateDrafts(hiring);
  assert.doesNotMatch([...none.emails.map((e) => e.emailBody), none.linkedinConnectionNote].join(" "), /noticed|DMARC policy|SPF record|fixes for acme\.com/);
});

test("track C, an agency or an SEO / AI-search company: overflow work, never a job application", () => {
  const [first, , third] = templateDrafts(agency).emails;
  assert.equal(pitchTrack(agency), "overflow");
  assert.equal(first.subjectLine, "Overflow engineering & SEO automation for Acme");
  assert.equal(first.emailBody, [
    "Hi Sam,",
    "I came across Acme. I build SEO automation, AI visibility tracking, and backend workflow integrations.",
    "I'm based in India with live overlap 9 AM–1 PM EST, and handle USD billing via Wise or Deel.",
    "Open to a quick 10-minute chat about white-label overflow work or a 15–20 hr/week retainer?",
    "Best,\nDivya",
  ].join("\n\n"));
  assert.doesNotMatch(first.emailBody, /opening at|role at|hiring engineers/);
  assert.match(third.emailBody, /white-label, under your brand\.[\s\S]*paid 1-week trial/);
  // A startup whose product is SEO or AI search gets the same pitch; an agency keeps it even with a DMARC finding.
  assert.equal(pitchTrack({ ...hiring, about: "An AI visibility platform for marketing teams." }), "overflow");
  assert.equal(pitchTrack({ ...hiring, about: "Payments API for clinics." }), "hiring");
  assert.equal(pitchTrack({ ...agency, siteAuditInsight: DMARC_NONE }), "overflow");
  assert.ok(templateDrafts({ ...agency, companyName: "The Very Long Named International Search Marketing and Automation Agency of Greater London Ltd" }).emails[0].subjectLine.length <= 80);
});

test("the two follow-ups keep the same greeting and sign-off, and the last one carries the low-risk offer", () => {
  for (const input of [hiring, finding, agency]) {
    const [first, second, third] = templateDrafts(input).emails;
    assert.equal(second.subjectLine, `Re: ${first.subjectLine}`);
    assert.match(second.emailBody, /^Hi Sam,\n\nFollowing up on my note from earlier this week\./);
    assert.match(third.emailBody, /Should I send details, or close this out\?\n\nBest,\nDivya$/);
    assert.match(third.emailBody, /paid 1-week trial/);
  }
  assert.match(templateDrafts(finding).emails[1].emailBody, /short list of fixes for acme\.com/);
  assert.match(templateDrafts(hiring).emails[1].emailBody, /short plan for how I would start/);
});

test("the LinkedIn note earns the connection first: one per track, 220 characters at most, no pitch", () => {
  assert.equal(templateDrafts(hiring).linkedinConnectionNote, "Hi Sam, I saw Acme is hiring engineers. I build backend APIs, integrations, and AI automation workflows. Would be glad to connect and learn more about your team!");
  assert.equal(templateDrafts(finding).linkedinConnectionNote, "Hi Sam, I noticed Acme's DMARC policy is set to p=none. I work on email infrastructure and deliverability. Happy to share a quick suggestion. Glad to connect!");
  assert.equal(templateDrafts(agency).linkedinConnectionNote, "Hi Sam, came across Acme and love what your team is building in AI and growth. Would be glad to connect!");
  assert.match(templateDrafts({ ...hiring, siteAuditInsight: INSIGHTS[1]! }).linkedinConnectionNote, /I noticed Acme has no DMARC record\./);
  assert.match(templateDrafts({ ...hiring, siteAuditInsight: INSIGHTS[2]! }).linkedinConnectionNote, /I noticed Acme has no SPF record\./);
  assert.equal(connectionNote("hiring", null, "Hanbo Xie", "Hestus, Inc."), "Hi Hanbo, I saw Hestus is hiring engineers. I build backend APIs, integrations, and AI automation workflows. Would be glad to connect and learn more about your team!");
  for (const input of variants) {
    const note = templateDrafts(input).linkedinConnectionNote;
    assert.ok(note.length <= LINKEDIN_NOTE_LIMIT, `${label(input)}: ${note.length} characters`);
    assert.doesNotMatch(note, /trial|retainer|invoic|white-label|10-minute|paid|part-time|http|\bundefined\b| {2}/i, label(input));
    assert.match(note, /^Hi [^,]+, /, label(input));
    assert.match(note, /[Gg]lad to connect/, label(input));
  }
  // A contact with no email is never told that an email was sent.
  assert.match(templateDrafts(hiring).linkedinFollowupDm, /I sent a short email too\./);
  assert.doesNotMatch(templateDrafts({ ...hiring, noEmail: true }).linkedinFollowupDm, /email/i);
});

test("the sender only claims work the repositories show", () => {
  for (const line of Object.values(SKILLS)) assert.doesNotMatch(line, /customers?|clients?|revenue|\$|users|high[- ]volume|million|%|\bk\b|\d+\s*years/i, line);
  for (const input of variants) for (const email of templateDrafts(input).emails) assert.doesNotMatch(email.emailBody, /been following|big fan|love what you|impressed by/i, "no flattery that is not true");
});

test("drafts that break a rule are caught before they reach the queue", () => {
  const good = templateDrafts(hiring).emails[0];
  assert.deepEqual(emailProblems(good.subjectLine, good.emailBody), []);
  const core = emailCore(good.emailBody);
  const wrap = (text: string) => `Hi Sam,\n\n${text}\n\nBest,\nDivya`;
  assert.match(emailProblems("hi", `${core}\n\nBest,\nDivya`)[0]!, /Start with a greeting/);
  assert.match(emailProblems("hi", `Hi Sam,\n\n${core}`)[0]!, /End with "Best," and "Divya"/);
  assert.match(emailProblems("hi", `Hi Sam,\n\n${core}\n\nCheers,\nDivya`)[0]!, /End with "Best,"/);
  assert.match(emailProblems("hi", wrap(Array.from({ length: 66 }, () => "word").join(" ")))[0]!, /66 words.*Keep it to 65/);
  assert.match(emailProblems("hi", wrap("Saw the role. Open to a paid trial?"))[0]!, /8 words.*at least 40/);
  assert.deepEqual(emailProblems("hi", wrap(Array.from({ length: 5 }, () => "One two three four five six seven eight.").join(" "))), [], "40 words is allowed");
  assert.match(emailProblems("hi", wrap(`${core} I hope this finds you well.`)).join(" "), /stock phrase/);
  assert.match(emailProblems("hi", wrap(core.replace("I've worked on", "I leverage AI to delve into"))).join(" "), /"leverage", "delve"/);
  assert.match(emailProblems("hi", wrap(core.replace("Acme", "[Company]"))).join(" "), /placeholder/);
  assert.match(emailProblems("hi", wrap(core.replace("Acme", "<b>Acme</b>"))).join(" "), /Plain text/);
  // The exact overstatement the old template made is refused, even in an email typed by hand.
  assert.match(emailProblems("hi", wrap(`Your DMARC policy is none, so fake emails from your domain still get through. ${core}`.split(" ").slice(0, 60).join(" "))).join(" "), /overstates a finding/);
  const set = templateDrafts(hiring);
  assert.match(draftSetProblems({ ...set, emails: [set.emails[0], set.emails[1], { ...set.emails[2], emailBody: wrap(Array.from({ length: 5 }, () => "One two three four five six seven eight.").join(" ")) }] })[0]!, /Email 3 must offer/);
  assert.equal(tidySubject("  Quick tip  for Acme.com!  "), "Quick tip for Acme.com");
  for (const phrase of ["delve", "leverage", "thrilled to apply", "I hope this finds you well", "between 40 and 65 words", "Do not write the greeting or the sign-off", "Never say that fake, spoofed or spam email is getting through"]) assert.ok(COPY_RULES.includes(phrase), phrase);
});
