import type { QuizFocus } from "@/modules/growth/curriculum";
import { FDE_PROMPTS, SPOKEN_PROMPTS, type Prompt } from "@/modules/growth/prompts";
import { analyseSpeech, withoutFillers } from "@/modules/mentor/clarity";
import type { MentorContext } from "@/modules/mentor/context";
import { ROLEPLAY_PRESETS, type MentorFeedback, type MentorMessage, type MentorMode, type RoleplayPreset } from "@/modules/mentor/modes";

/**
 * The mentor that answers when no AI key is set, or when the AI does not reply.
 * It follows fixed scripts, so every mode still works out of the box: it uses
 * your real numbers, asks real questions and scores answers with simple rules.
 */
export type ScriptedReply = { say: string; feedback: MentorFeedback | null; telugu: string | null; log: { priority?: string; decision?: string; promise?: string } | null };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lastUser = (messages: MentorMessage[]) => [...messages].reverse().find((m) => m.role === "user")?.content.trim() ?? "";
const userTurns = (messages: MentorMessage[]) => messages.filter((m) => m.role === "user").length;
const reply = (say: string, extra: Partial<ScriptedReply> = {}): ScriptedReply => ({ say, feedback: null, telugu: null, log: null, ...extra });

function checkin(messages: MentorMessage[], ctx: MentorContext): ScriptedReply {
  const said = lastUser(messages);
  const { news, jobs, accountability } = ctx;
  switch (userTurns(messages)) {
    case 0:
      return reply(`Let's check in. Today you have read ${plural(news.readToday, "story", "stories")}, and ${news.unread} are unread. You sent ${plural(jobs.appliedToday, "application")} today and ${jobs.appliedThisWeek + jobs.pitchesThisWeek} this week. ${jobs.followUpsDue ? `${plural(jobs.followUpsDue, "follow-up")} ${jobs.followUpsDue === 1 ? "is" : "are"} due.` : "No follow-ups are due."} First question: have you read today's tech news?`);
    case 1:
      return reply(`${news.readToday ? `Good. I can see ${plural(news.readToday, "story", "stories")} marked read today.` : "Your radar shows nothing marked read today. Play the three-minute audio brief on the Tech Radar tab: it takes less time than one video."} Next: have you applied to a job or sent a pitch today?`);
    case 2: {
      const next = jobs.followUps[0] ? `Start with the follow-up to ${jobs.followUps[0].company}: it is two lines and already written for you.` : jobs.topNew[0] ? `Your best new match is ${jobs.topNew[0].title} at ${jobs.topNew[0].company}, at ${jobs.topNew[0].matchScore} percent. Draft the pitch for that one.` : "Press Refresh now on the Opportunities tab to load new matches.";
      return reply(`${jobs.appliedToday ? `Yes, ${plural(jobs.appliedToday, "application")} went out today. Keep that going.` : `Nothing is marked applied today yet. ${next}`} Now say your number one priority for today in one sentence.${accountability.priority ? ` You wrote earlier: ${accountability.priority}` : ""}`);
    }
    case 3:
      return reply("Saved as today's number one priority. Now tell me one fast decision you made today, or one you will make in the next hour.", { log: { priority: said } });
    case 4:
      return reply("Saved. Last one: what is one promise you kept, or will keep, today?", { log: { decision: said } });
    case 5:
      return reply(`Saved. All three lines are in for today${accountability.streak ? `, and your streak is ${plural(accountability.streak, "day")}` : ""}. Now close this and do the priority first. Come back when it is done.`, { log: { promise: said } });
    default:
      return reply("Today's check-in is complete. If you have a doubt, switch to the coach mode. If you want practice, start the mock interviewer.");
  }
}

const QUESTIONS: Prompt[] = [...FDE_PROMPTS, ...SPOKEN_PROMPTS];
const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
/** A different opening question each day, alternating technical and spoken prompts. */
const questionAt = (day: string, turn: number) => QUESTIONS[(dayNumber(day) * 7 + turn * 11) % QUESTIONS.length]!;

const STOP = new Set("the a an and or of to in on for is are was it its that this with as by at from be not no one each per then than into over your you i my we our".split(" "));
const keyWords = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w));

/** Scores an answer on what can be measured without AI: coverage of the key points, length and filler words. */
export function ruleFeedback(answer: string, prompt: Prompt): MentorFeedback {
  const said = new Set(keyWords(answer));
  const covered = prompt.points.filter((point) => {
    const words = keyWords(point);
    return words.filter((w) => said.has(w)).length >= Math.max(1, Math.ceil(words.length * 0.3));
  });
  const { words, fillerCount } = analyseSpeech(answer, 0);
  let score = 3 + covered.length * 2;
  if (words >= 60 && words <= 220) score += 1;
  if (words < 25) score -= 1;
  if (fillerCount > 3) score -= 1;
  const strengths = [
    covered.length ? `You covered ${covered.length} of the ${prompt.points.length} key points.` : "",
    words >= 60 && words <= 220 ? "The length was right for a two-minute answer." : "",
    fillerCount === 0 && words >= 25 ? "No filler words." : "",
  ].filter(Boolean);
  const missed = prompt.points.filter((p) => !covered.includes(p));
  const fixes = [
    missed[0] ? `You did not mention this: ${missed[0]}.` : "",
    words < 60 ? "It was too short. Give the situation, what you did, and the result." : words > 220 ? "It was long. Lead with the answer, then give two reasons." : "",
    fillerCount > 3 ? `You used ${fillerCount} filler words. Pause silently instead.` : "",
  ].filter(Boolean);
  return {
    score: Math.max(1, Math.min(10, score)),
    strengths: strengths.length ? strengths : ["You answered out loud, which is the hard part."],
    fixes: fixes.length ? fixes : ["Add one concrete detail from the code, such as a table, a key or a header name."],
    upgradedAnswer: `${prompt.points.map((p) => `${p}.`).join(" ")} That is the order I would say it in: what happens first, what protects the data, and what the customer sees.`,
  };
}

function interview(messages: MentorMessage[], ctx: MentorContext): ScriptedReply {
  const turn = userTurns(messages);
  const next = questionAt(ctx.today, turn);
  if (turn === 0) return reply(`I am your interviewer today. One question at a time. This one is about ${next.from}. ${next.question}`);
  const feedback = ruleFeedback(lastUser(messages), questionAt(ctx.today, turn - 1));
  return reply(`Next question, about ${next.from}. ${next.question}`, { feedback });
}

const PRINCIPLE_TURNS = [
  "First, a direct question. Tell me about a moment on a project, real or imagined, where this principle mattered. What did you do?",
  "Now a scenario. I am the client's process owner and I say: this is not how we work here, and I do not have time for this. Answer me in a way that shows the principle.",
  "Last one. In two sentences, how would you explain this principle to a new engineer joining your team?",
];
const focusQuestion = (focus: QuizFocus, turn: number) => focus.kind === "principle"
  ? PRINCIPLE_TURNS[turn % PRINCIPLE_TURNS.length]!
  : focus.kind === "project"
    ? turn === 0 ? `Walk me through ${focus.topics[0]}, from where it starts to where it ends.` : `In ${focus.label}, explain ${focus.topics[turn % focus.topics.length]}: what it does, why you built it and how it works.`
  : `Explain this the way you would to a client's IT team, with one concrete example: ${focus.topics[turn % focus.topics.length]}.`;

/** Without AI the facts cannot be checked, so a quiz answer is scored on length, filler words and whether it used the topic's own terms. */
function focusFeedback(answer: string, about: string, modelAnswer = ""): MentorFeedback {
  const said = new Set(keyWords(answer));
  const terms = [...new Set(keyWords(about))];
  const used = terms.filter((w) => said.has(w)).length;
  const { words, fillerCount } = analyseSpeech(answer, 0);
  const onTopic = used >= Math.max(1, Math.ceil(terms.length * 0.3));
  const score = 4 + (onTopic ? 2 : 0) + (words >= 60 && words <= 220 ? 2 : words >= 30 ? 1 : 0) - (fillerCount > 3 ? 1 : 0);
  return {
    score: Math.max(1, Math.min(10, score)),
    strengths: [onTopic ? "You stayed on the topic and used its terms." : "", words >= 60 && words <= 220 ? "The length was right for a two-minute answer." : "", fillerCount === 0 && words >= 25 ? "No filler words." : ""].filter(Boolean),
    fixes: [
      onTopic ? "" : "Name the topic's key terms and say what each one does.",
      words < 60 ? "It was too short. Define it, give one example, then say what goes wrong without it." : words > 220 ? "It was long. Lead with the definition, then one example." : "",
      modelAnswer ? "The scripted mentor only checks which terms you used. Compare your answer with the one below, or add LLM_API_KEY for a real review." : "The scripted mentor cannot check facts. Compare your answer with the module's linked documentation, or add LLM_API_KEY for a real review.",
    ].filter(Boolean),
    upgradedAnswer: modelAnswer,
  };
}

function focusedInterview(messages: MentorMessage[], focus: QuizFocus): ScriptedReply {
  const turn = userTurns(messages);
  if (turn === 0) return reply(`${focus.kind === "principle" ? `Let's practise ${focus.label}. ${focus.topics[0]}` : focus.kind === "project" ? `Let's practise explaining ${focus.label} out loud. One question at a time.` : `This is a quiz on ${focus.label}. One question at a time.`} ${focusQuestion(focus, 0)}`);
  const asked = (turn - 1) % focus.topics.length;
  const about = focus.kind === "principle" ? `${focus.label} ${focus.topics[0]} ${focus.detail}` : focus.facts?.[asked] ?? focus.topics[asked]!;
  return reply(`Next. ${focusQuestion(focus, turn)}`, { feedback: focusFeedback(lastUser(messages), about, focus.answers?.[asked]) });
}

const SCRIPTS: Record<RoleplayPreset, string[]> = {
  salary: [
    "Thanks for joining. Before we talk about the offer: why are you leaving your current role?",
    "Understood. What salary are you expecting for this position?",
    "That is above our band for this level. We were thinking about twenty percent lower. How do you see that?",
    "What would make you say yes today, apart from the number?",
    "Last question: when can you start, and is anything else pending with other companies?",
    "End of scene. Review: did you name a range instead of one number, give a reason linked to the work, and stay quiet after stating it? Say your range once more, slowly, as your final answer.",
  ],
  techlead: [
    "I have read your resume. Pick one project and tell me its riskiest design decision. Be specific.",
    "What happens when that part fails at three in the morning? Walk me through the first ten minutes.",
    "You scale from one API process to five. What breaks first, and how do you know?",
    "A provider sends the same webhook twice, and the second arrives while the first is still being processed. What stops a duplicate?",
    "What is one thing in that codebase you know is wrong and have not fixed? Why not?",
    "End of scene. Review: a tech lead trusts people who name limits without being asked. Say again, in two sentences, the weakest part of your design and what you would do about it.",
  ],
  discovery: [
    "Hi. I posted that job because our website stuff is a mess and we are losing leads. Can you fix it, and how much?",
    "Honestly I am not sure what it costs us. A few enquiries a week go unanswered, I think.",
    "We tried a plugin last year. It broke after an update and nobody knew how to repair it.",
    "It is me and my office manager. She would be the one using it every day.",
    "Your price sounds high. Another freelancer quoted half of that.",
    "End of scene. Review: did you ask what the problem costs, who uses it and what was tried before you named a price? Now say your price and first step in two calm sentences.",
  ],
  decision: [
    "Fast decision. Say it as exactly two options: Option A is what, and Option B is what?",
    "In one sentence each: what is the worst realistic result of A, and of B?",
    "Which of the two could you undo within a week?",
    "Here is the rule. If both are survivable, take the one you can undo. If neither can be undone, take the one you would regret not trying. Now say out loud: I choose A, or I choose B.",
    "Decided. I have saved it as today's fast decision. Do the first step in the next ten minutes, and do not reopen it today.",
  ],
};

function roleplay(messages: MentorMessage[], preset: RoleplayPreset): ScriptedReply {
  const script = SCRIPTS[preset];
  const turn = userTurns(messages);
  if (turn === 0) return reply(`Scene: ${ROLEPLAY_PRESETS[preset].label}. I am playing ${ROLEPLAY_PRESETS[preset].plays}. ${script[0]}`);
  const line = script[Math.min(turn, script.length - 1)]!;
  // The decision helper saves the choice the moment it is spoken.
  if (preset === "decision" && turn === script.length - 1) return reply(line, { log: { decision: lastUser(messages) } });
  return reply(turn >= script.length ? "The scene is over. Start it again, or pick another scene." : line);
}

const TELUGU = /[\u0C00-\u0C7F]/;

function coach(messages: MentorMessage[]): ScriptedReply {
  const said = lastUser(messages);
  if (!said) return reply("Speak in Telugu or in rough English, and I will give it back as clear English. What do you want to say?");
  if (TELUGU.test(said)) {
    return reply("I heard Telugu, but translation needs the AI. Add LLM_API_KEY in your settings to turn it on. For now, say the same thing in rough English and I will clean it up.", { telugu: "తెలుగు అనువాదానికి AI కీ అవసరం. ప్రస్తుతానికి అదే విషయాన్ని ఇంగ్లీష్‌లో చెప్పండి." });
  }
  const clean = withoutFillers(said);
  const tidy = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) + (/[.!?]$/.test(clean) ? "" : ".") : said;
  return reply(`Here is your sentence without the filler words: ${tidy} Say it once more, slowly. For full rewriting and Telugu explanations, add LLM_API_KEY.`);
}

export function scriptedReply(mode: MentorMode, preset: RoleplayPreset, messages: MentorMessage[], ctx: MentorContext, focus: QuizFocus | null = null): ScriptedReply {
  if (mode === "checkin") return checkin(messages, ctx);
  if (mode === "interview") return focus ? focusedInterview(messages, focus) : interview(messages, ctx);
  if (mode === "roleplay") return roleplay(messages, preset);
  return coach(messages);
}
