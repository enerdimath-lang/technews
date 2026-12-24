import { z } from "zod";
import { ApiError, readJson, route } from "@/modules/shared/api";
import { saveClip } from "@/modules/news/capture";
import { TELEGRAM_SOURCE } from "@/modules/shared/constants";
import { log } from "@/modules/shared/logger";
import { secretMatches } from "@/modules/shared/session";

export const maxDuration = 120;

const entity = z.object({ type: z.string(), url: z.string().optional() });
const update = z.object({
  message: z
    .object({
      chat: z.object({ id: z.number() }),
      text: z.string().optional(),
      caption: z.string().optional(),
      entities: z.array(entity).optional(),
      caption_entities: z.array(entity).optional(),
    })
    .optional(),
});

const LABELS = { NEWS: "Tech Radar", OPPORTUNITY: "Opportunities", LEARNING: "your Roadmap", NOTE: "Saved notes" };

/** Telegram delivers a JSON reply in the webhook response, so no bot token is stored here. */
const reply = (chatId: number, text: string) => Response.json({ method: "sendMessage", chat_id: chatId, text });

export const POST = route(async (request) => {
  if (!secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_BOT_SECRET)) throw new ApiError(401, "Unauthorized");
  const { message } = await readJson(request, update);
  if (!message) return Response.json({ ok: true });
  const chatId = message.chat.id;

  // Anyone can find and message a bot, so only your own chat may save things.
  const allowed = process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim();
  if (!allowed) return reply(chatId, `Your chat id is ${chatId}. Set TELEGRAM_ALLOWED_CHAT_ID to this value and redeploy to start saving.`);
  if (String(chatId) !== allowed) return Response.json({ ok: true });

  const body = (message.text ?? message.caption ?? "").trim();
  // Links hidden behind words are only present in the entities.
  const hidden = [...(message.entities ?? []), ...(message.caption_entities ?? [])].flatMap((e) => (e.url && !body.includes(e.url) ? [e.url] : []));
  const content = [body, ...hidden].join("\n").trim().slice(0, 20_000);
  if (!content || content === "/start") return reply(chatId, "Send me a link or some text and I will file it in your hub.");

  try {
    const { kind, title, duplicate } = await saveClip(content, TELEGRAM_SOURCE);
    return reply(chatId, `${duplicate ? "Already in" : "Saved to"} ${LABELS[kind]}: ${title}`);
  } catch (error) {
    // A 5xx would make Telegram resend the same message repeatedly.
    log.error("telegram.clip_failed", { error });
    return reply(chatId, "Sorry, that could not be saved. Please try again.");
  }
});
