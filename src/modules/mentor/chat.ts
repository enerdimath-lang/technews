import { z } from "zod";
import { askJson, isLlmConfigured, text } from "@/integrations/llm";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { truncate } from "@/modules/shared/text";
import { getMentorContext, type MentorContext } from "@/modules/mentor/context";
import { ROLEPLAY_PRESETS, type MentorLanguage, type MentorMessage, type MentorMode, type MentorReply, type RoleplayPreset } from "@/modules/mentor/modes";
import { scriptedReply } from "@/modules/mentor/scripted";

export type MentorRequest = { mode: MentorMode; preset: RoleplayPreset; language: MentorLanguage; messages: MentorMessage[]; spokenSeconds: number };

const RULES = `You are a calm, direct personal mentor for one software engineer in India who is building speaking confidence.
Your reply is read aloud by a speech engine, so write the way a person talks: short sentences, no lists, no markdown, no emojis, no symbols.
Keep "say" under 80 words. Ask one question at a time and always end with either a question or a clear next action.
Be honest and specific. Never praise without a reason. Never invent facts about the user: use only the context you are given and what they said.
The context numbers come from their own database today. Use them when they are relevant, and never read them out as a list.
Return {"say": string, "feedback": object or null, "telugu": string or null, "log": object or null}.`;

const MODE_PROMPTS: Record<MentorMode, (preset: RoleplayPreset) => string> = {
  checkin: () => `MODE: daily check-in and accountability partner.
Open by reacting to their real numbers, then ask, one per turn: did they read today's tech news, did they apply to jobs or send pitches or connection requests, and are follow-ups pending.
If the numbers contradict what they say, point it out kindly. Answer any doubt they raise in plain words.
Then collect three things, one per turn: their number one priority today, one fast decision made, one promise kept.
Whenever they state one of these, put it in "log" as {"priority"|"decision"|"promise": "<their words, tidied into one clear sentence>"}. Only include a field they actually stated in this turn. "feedback" and "telugu" are null.`,
  interview: () => `MODE: mock interviewer for Forward Deployed Engineer, AI automation and backend roles.
Ask exactly one realistic technical or behavioural question at a time, based on their resume summary and three projects. Vary projects and question types.
When the conversation is empty, greet in one sentence and ask the first question; "feedback" is null.
After each answer, set "feedback" to {"score": 1-10, "strengths": [up to 2 short sentences], "fixes": [up to 3 short sentences covering grammar, clarity and technical gaps], "upgradedAnswer": "<their answer rewritten as a confident senior engineer would say it, 60-110 words, first person, using only facts from their projects>"}.
Then "say" holds only a one-sentence reaction and the next question. Score honestly: 5 is average, 8 would pass a real interview. "telugu" and "log" are null.`,
  roleplay: (preset) => `MODE: roleplay. ${ROLEPLAY_PRESETS[preset].scene}
Stay in character in "say". Do not coach during the scene. After about five exchanges, or when they say stop, leave the character and give "feedback" as {"score": 1-10, "strengths": [...], "fixes": [...], "upgradedAnswer": "<the single best line they could have said>"}.${preset === "decision" ? ` When they state their final choice, put it in "log" as {"decision": "<Chose X over Y because Z>"}.` : ` "log" is null.`} "telugu" is null.`,
  coach: () => `MODE: Telugu-to-English and open doubt coach.
They may speak Telugu, mixed Telugu-English, or rough English. Work out what they mean.
If they said a sentence they want to express: put the natural senior-engineer English version in "say", introduced by a few words such as "You can say:", then ask them to repeat it.
If they asked a doubt or question: answer it in "say" in plain English.
Set "telugu" to one or two sentences in Telugu script explaining the key English phrase or the answer. "feedback" and "log" are null.`,
};

const line = z.string().trim().max(300).nullish().transform((s) => s || undefined);
const replySchema = z.object({
  say: text(900),
  feedback: z.object({
    score: z.coerce.number().min(1).max(10).transform(Math.round),
    strengths: z.array(text(240)).catch([]).transform((l) => l.slice(0, 3)),
    fixes: z.array(text(240)).catch([]).transform((l) => l.slice(0, 3)),
    upgradedAnswer: z.string().trim().catch("").transform((s) => truncate(s, 900)),
  }).nullish().catch(null),
  telugu: z.string().trim().nullish().transform((s) => (s ? truncate(s, 500) : null)),
  log: z.object({ priority: line, decision: line, promise: line }).nullish().catch(null),
});

const LABELS = { priority: "Today's #1 priority", decision: "1 fast decision made", promise: "1 promise kept" } as const;

/** Saves the accountability lines the user stated in this turn. Lines they did not mention are left as they are. */
async function saveLog(entry: { priority?: string; decision?: string; promise?: string } | null | undefined) {
  const data = Object.fromEntries(Object.entries(entry ?? {}).filter(([key, value]) => key in LABELS && typeof value === "string" && value.trim()).map(([key, value]) => [key, truncate(String(value).trim(), 300)]));
  const keys = Object.keys(data) as (keyof typeof LABELS)[];
  if (!keys.length) return [];
  const day = istDay();
  await db().dailyLog.upsert({ where: { day }, create: { day, ...data }, update: data });
  return keys.map((key) => LABELS[key]);
}

/** The model sees the numbers and projects, never raw rows. */
const forModel = (ctx: MentorContext) => ({ today: ctx.today, news: ctx.news, jobs: ctx.jobs, accountabilityToday: ctx.accountability, resumeSummary: ctx.resumeSummary, projects: ctx.projects });

export async function mentorReply(request: MentorRequest): Promise<MentorReply> {
  const { mode, preset, messages } = request;
  const ctx = await getMentorContext();
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  let answer: { say: string; feedback: MentorReply["feedback"]; telugu: string | null; log?: { priority?: string; decision?: string; promise?: string } | null } | null = null;
  let ai = false;

  if (isLlmConfigured()) {
    try {
      const out = await askJson(
        `${RULES}\n\n${MODE_PROMPTS[mode](preset)}`,
        { context: forModel(ctx), userSpeaksIn: request.language, conversation: messages.slice(-16).map((m) => ({ who: m.role, said: truncate(m.content, 1500) })) },
        replySchema,
      );
      answer = { say: out.say, feedback: out.feedback ?? null, telugu: out.telugu, log: out.log };
      ai = true;
    } catch (error) {
      log.warn("mentor.ai_failed_using_script", { mode, error: (error as Error).message });
    }
  }
  answer ??= scriptedReply(mode, preset, messages, ctx);

  const logged = await saveLog(answer.log);
  // A spoken answer in any practice mode counts toward this week's active practice days.
  if (lastUser && request.spokenSeconds >= 5 && mode !== "checkin") {
    const question = [...messages].reverse().find((m) => m.role === "mentor")?.content ?? mode;
    await db().practiceSession.create({ data: { day: istDay(), promptId: `mentor-${mode}`, prompt: truncate(question, 400), seconds: Math.min(Math.round(request.spokenSeconds), 900), transcript: truncate(lastUser.content, 10_000) } });
  }
  log.info("mentor.replied", { mode, preset: mode === "roleplay" ? preset : undefined, turns: messages.length, ai, logged: logged.length, scored: answer.feedback?.score });
  return { say: answer.say, feedback: answer.feedback, telugu: answer.telugu, logged, ai };
}
