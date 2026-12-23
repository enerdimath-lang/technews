import { decodeHTML } from "entities";

export function stripHtml(html: string) {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, "\n")
    .replace(/<p>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeHTML(text)
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n\s*/g, "\n")
    .trim();
}

const BOILERPLATE = [
  /(^|\s)The post [^\n]{1,300}? appeared first on [^\n]*/gi,
  /(^|\s)This (article|post|story) (was )?(first|originally) (appeared|published) (on|in|at) [^\n]*/gi,
  /(^|\s)Contribute to \S+ development by creating an account on GitHub\.?/gi,
  /(^|\s)(Continue reading|Read more|Read the full (story|article|post))\b[^\n.]{0,120}[.…→»]*\s*$/gim,
  /^\s*A (blog post|post|article) by [^\n]{1,80} on Hugging Face\.?\s*$/gim,
  /^\s*https?:\/\/\S+\s*$/gim,
  /^\s*Discussion\s*\|\s*Link\s*$/gim,
  /\s*\[(…|\.\.\.)\]/g,
];

/** Plain text from a feed field: no tags, no (double-encoded) entities, no WordPress or RSS footers. */
export function cleanFeedText(html: string) {
  const text = decodeHTML(stripHtml(html)).replace(/\u0000/g, "");
  return BOILERPLATE.reduce((t, pattern) => t.replace(pattern, " "), text).replace(/ *\n\s*/g, "\n").replace(/ {2,}/g, " ").trim();
}

const MIN_HEADLINE = 18;

/** False for leftovers such as "- Search Engine Land", where a feed sent its own name instead of a headline. */
export function isUsableHeadline(title: string, source: string) {
  const trimmed = title.trim();
  if (/^[-–—]/.test(trimmed)) return false;
  // The hub is written in English, so headlines mostly in another script are skipped.
  const letters = trimmed.match(/\p{L}/gu)?.length ?? 0;
  if (letters > (trimmed.match(/\p{Script=Latin}/gu)?.length ?? 0) * 1.4) return false;
  const name = source.trim().toLowerCase();
  let rest = trimmed.toLowerCase();
  if (name && rest.endsWith(name)) rest = rest.slice(0, -name.length).replace(/[\s|:–—-]+$/, "");
  return rest.length >= MIN_HEADLINE;
}

export function truncate(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > max * 0.6 ? space : undefined).trimEnd()}…`;
}

/** Splits after . ! or ? unless the dot belongs to an abbreviation or the next word is lowercase ("in U.S. search"). */
const SENTENCE_END = /(?<=[.!?]["'”’)]?)(?<!\b(?:U\.S|U\.K|E\.U|Inc|Ltd|Corp|Co|vs|e\.g|i\.e|Mr|Mrs|Ms|Dr|No|St)\.)\s+(?!\p{Ll}+\s)|\n+/u;

export function sentences(text: string, max: number, maxLength = 200) {
  return text
    .split(SENTENCE_END)
    .map((s) => s.replace(/^[-•*#>\s]+/, "").trim())
    .filter((s) => s.length > 25)
    .slice(0, max)
    .map((s) => truncate(s, maxLength));
}

/** Returns a normalised http(s) URL, or null. Feeds are untrusted, so javascript: and friends must not reach an href. */
export function safeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref$|ref_src$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

export const findUrls = (text: string) =>
  [...text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)]
    .map((m) => safeUrl(m[0].replace(/[).,;:!?\]]+$/, "")))
    .filter((u): u is string => u !== null);

const STOP_WORDS = new Set("a an and are as at be by for from has have how in into is it its new of on or our that the this to with your you we will can now why what".split(" "));

export const titleTokens = (title: string) =>
  new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}.+#\s]/gu, " ")
      .split(/\s+/)
      .map((w) => w.replace(/^\.+|\.+$/g, ""))
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w)),
  );

/** True when two headlines share most of their meaningful words. */
export function sameStory(a: Set<string>, b: Set<string>) {
  if (a.size < 3 || b.size < 3) return a.size === b.size && [...a].every((w) => b.has(w));
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared) >= 0.5;
}
