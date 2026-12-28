import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { mentorReply } from "@/modules/mentor/chat";
import { MENTOR_MODE_KEYS, ROLEPLAY_PRESET_KEYS } from "@/modules/mentor/modes";

export const maxDuration = 120;

const input = z.object({
  mode: z.enum(MENTOR_MODE_KEYS),
  preset: z.enum(ROLEPLAY_PRESET_KEYS).default("salary"),
  language: z.enum(["en-IN", "te-IN"]).default("en-IN"),
  // The whole conversation so far; an empty list asks the mentor to open.
  messages: z.array(z.object({ role: z.enum(["user", "mentor"]), content: z.string().trim().min(1).max(4000) })).max(60),
  // How long the last answer took to say, measured in the browser. Zero for typed answers.
  spokenSeconds: z.number().min(0).max(900).default(0),
  // A curriculum module id or "principle-N": the mock interviewer quizzes on that alone.
  focus: z.string().max(80).optional(),
});

/**
 * One turn of the voice mentor. The browser does the listening and the speaking;
 * this route only decides what the mentor says next. It always answers: with no
 * AI key, or when the AI fails, the built-in scripted mentor replies instead.
 */
export const POST = privateRoute(async (request) => Response.json(await mentorReply(await readJson(request, input))));
