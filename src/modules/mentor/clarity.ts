/**
 * The speaking clarity meter. It runs in the browser on the transcript of what
 * you just said: nothing is sent anywhere to be measured.
 */

/** Words that fill a pause. Longer phrases come first so "you know" is not counted as two things. */
export const FILLERS = ["you know", "i mean", "sort of", "kind of", "basically", "actually", "literally", "like", "um", "umm", "uh", "er", "hmm"] as const;

const FILLER_PATTERN = new RegExp(`\\b(${FILLERS.join("|")})\\b`, "gi");

export type Pace = "too slow" | "calm" | "good" | "fast";
export type Clarity = { words: number; seconds: number; wpm: number | null; pace: Pace | null; fillers: { word: string; count: number }[]; fillerCount: number };

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** A calm, clear interview pace is about 110 to 150 words a minute. */
export function paceFor(wpm: number): Pace {
  if (wpm < 90) return "too slow";
  if (wpm < 120) return "calm";
  if (wpm <= 160) return "good";
  return "fast";
}

/** Words per minute needs a real duration; typed answers and very short ones get fillers only. */
export function analyseSpeech(text: string, seconds: number): Clarity {
  const words = countWords(text);
  const counts = new Map<string, number>();
  for (const match of text.matchAll(FILLER_PATTERN)) {
    const word = match[1]!.toLowerCase().replace(/^umm$/, "um");
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const fillers = [...counts].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count);
  const measurable = seconds >= 4 && words >= 8;
  const wpm = measurable ? Math.round((words / seconds) * 60) : null;
  return { words, seconds: Math.round(seconds), wpm, pace: wpm === null ? null : paceFor(wpm), fillers, fillerCount: fillers.reduce((sum, f) => sum + f.count, 0) };
}

/** The text cut into plain and filler pieces, for highlighting. */
export function highlightFillers(text: string): { text: string; filler: boolean }[] {
  const parts: { text: string; filler: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(FILLER_PATTERN)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), filler: false });
    parts.push({ text: match[0], filler: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), filler: false });
  return parts;
}

/** The same sentence without the fillers, used when no AI key is set. */
export const withoutFillers = (text: string) =>
  text.replace(FILLER_PATTERN, "").replace(/\s+([,.!?])/g, "$1").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").replace(/^[\s,]+/, "").trim();
