/**
 * How every message written in your name should sound: like a friendly engineer
 * typed it, not like a cover letter. Used by the templates' tests and given to
 * the AI, whose draft is thrown away if it uses one of the banned phrases.
 */
export const BANNED_PHRASES = [
  "I am writing because", "I would like to be considered", "Relevant proof", "About me:", "leverage", "delve",
  "excited to connect", "I hope this finds you well", "I am reaching out", "passionate", "synergy", "esteemed", "thrilled",
] as const;

export const soundsStiff = (text: string) => BANNED_PHRASES.some((phrase) => text.toLowerCase().includes(phrase.toLowerCase()));

export const TONE_RULES = `Tone: write like a real, friendly engineer typing a quick message, not a cover letter.
- Simple everyday English. Short sentences, under 15 words each. Contractions are fine (I'm, you're).
- Never use these phrases: ${BANNED_PHRASES.map((p) => `"${p}"`).join(", ")}.
- No flattery, no buzzwords, no emojis, no hashtags, no exclamation marks.`;

/** Sentences longer than `max` words, for tests. */
export const longSentences = (text: string, max = 15) =>
  text.split(/(?<=[.?!])\s+|\n+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).filter(Boolean).length > max);
