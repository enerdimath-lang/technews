/** The four ways to talk to the mentor, and the roleplay presets. Safe to import in the browser. */
export const MENTOR_MODES = {
  checkin: { label: "Daily check-in", blurb: "Your accountability partner. Asks about news, applications and follow-ups using your real numbers, then logs your three lines for today." },
  interview: { label: "Mock interviewer", blurb: "One question at a time from your resume and projects. After each answer: a score out of 10, what to fix, and a stronger answer to repeat." },
  roleplay: { label: "Roleplay simulator", blurb: "Practise a hard conversation before it happens. Pick a scene and the mentor plays the other person." },
  coach: { label: "Telugu to English coach", blurb: "Speak in Telugu or rough English. Get it back as natural senior-engineer English, with a short Telugu explanation." },
} as const;
export type MentorMode = keyof typeof MENTOR_MODES;
export const MENTOR_MODE_KEYS = Object.keys(MENTOR_MODES) as [MentorMode, ...MentorMode[]];

export const ROLEPLAY_PRESETS = {
  salary: { label: "HR exit and salary negotiation", plays: "an HR manager", scene: "You are an HR manager. First ask why the candidate is leaving their current role, then move to salary: ask for their expectation, push back once with a lower number, and test whether they stay calm and give a reasoned range." },
  techlead: { label: "Tough tech lead architecture grill", plays: "a sceptical tech lead", scene: "You are a sceptical senior tech lead. Pick one of the candidate's projects and challenge its design: failure modes, scaling from one process to five, idempotency, tenant isolation. Interrupt vague answers with 'be specific'." },
  discovery: { label: "Contractor sales discovery call", plays: "a small business owner", scene: "You are a busy small business owner who posted a freelance job. You are vague about what you need and worried about price. Answer the contractor's questions briefly; reward sharp diagnostic questions with real detail, and object once to the price." },
  decision: { label: "60-second fast decision helper", plays: "a decisive coach", scene: "You are a decisive coach. The user overthinks. Make them state the decision as exactly Option A versus Option B, ask at most two short questions, then tell them which option you would pick and why in two sentences, and make them say their choice out loud." },
} as const;
export type RoleplayPreset = keyof typeof ROLEPLAY_PRESETS;
export const ROLEPLAY_PRESET_KEYS = Object.keys(ROLEPLAY_PRESETS) as [RoleplayPreset, ...RoleplayPreset[]];

export const MENTOR_LANGUAGES = { "en-IN": "English", "te-IN": "తెలుగు (Telugu)" } as const;
export type MentorLanguage = keyof typeof MENTOR_LANGUAGES;

export type MentorMessage = { role: "user" | "mentor"; content: string };
export type MentorFeedback = { score: number; strengths: string[]; fixes: string[]; upgradedAnswer: string };
export type MentorReply = {
  /** What the mentor says out loud. */
  say: string;
  feedback: MentorFeedback | null;
  /** A short explanation in Telugu, in coach mode. */
  telugu: string | null;
  /** Which lines of today's accountability log were saved from this turn. */
  logged: string[];
  /** False when the built-in scripted mentor answered because no AI key is set or the AI did not answer. */
  ai: boolean;
};

/** Everything a feedback block says, as one string for the speech engine. */
export const feedbackSpeech = (f: MentorFeedback) =>
  [`Score: ${f.score} out of 10.`, f.strengths.length ? `What worked: ${f.strengths.join(" ")}` : "", f.fixes.length ? `To fix: ${f.fixes.join(" ")}` : "", f.upgradedAnswer ? `Try saying it like this. ${f.upgradedAnswer}` : ""].filter(Boolean).join(" ");
