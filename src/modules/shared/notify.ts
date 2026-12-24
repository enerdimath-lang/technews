import { fetchText } from "@/modules/shared/http";
import { log } from "@/modules/shared/logger";
import { safeUrl } from "@/modules/shared/text";

export type Delivery = "sent" | "skipped" | "failed";

const TELEGRAM_LIMIT = 4096;

/** The chat that receives pushes. Falls back to the chat already allowed to save items. */
const telegramChat = () => process.env.TELEGRAM_CHAT_ID?.trim() || process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim();

export const isTelegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && telegramChat());

/** Sends plain text through the Telegram Bot API. Does nothing when the two settings are missing. */
export async function sendTelegram(text: string): Promise<Delivery> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = telegramChat();
  if (!token || !chatId) return "skipped";
  try {
    await fetchText(`https://api.telegram.org/bot${token}/sendMessage`, {
      // Never retried: after a timeout the message may already have been delivered.
      method: "POST", retry: false, headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.length > TELEGRAM_LIMIT ? `${text.slice(0, TELEGRAM_LIMIT - 1)}…` : text, link_preview_options: { is_disabled: true } }),
    });
    return "sent";
  } catch (error) {
    // The message only: the request URL holds the bot token and must never be logged.
    log.error("notify.telegram_failed", { error: (error as Error).message });
    return "failed";
  }
}

/**
 * Posts {subject, text} as JSON to BRIEF_WEBHOOK_URL. Point it at a Zapier, Make or
 * n8n hook that sends an email, or at any service that accepts a JSON POST.
 */
export async function sendWebhook(subject: string, text: string): Promise<Delivery> {
  const url = safeUrl(process.env.BRIEF_WEBHOOK_URL);
  if (!url) return "skipped";
  try {
    await fetchText(url, { method: "POST", retry: false, headers: { "content-type": "application/json" }, body: JSON.stringify({ subject, text }) });
    return "sent";
  } catch (error) {
    log.error("notify.webhook_failed", { error: (error as Error).message });
    return "failed";
  }
}
