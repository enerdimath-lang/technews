import type { ResourceTypeKey } from "@/modules/shared/constants";
import { extractTools } from "@/modules/news/heuristics";
import { sentences, truncate } from "@/modules/shared/text";

export type ClipKind = "NEWS" | "OPPORTUNITY" | "LEARNING";

export function guessClipKind(text: string): ClipKind {
  if (/\b(hiring|job opening|we'?re looking for|apply (now|here)|freelanc\w*|vacanc\w+|send (your )?(cv|resume))\b/i.test(text)) return "OPPORTUNITY";
  if (/youtube\.com|youtu\.be|github\.com|\b(tutorial|course|documentation|how to|guide|learn)\b|\/docs?\//i.test(text)) return "LEARNING";
  return "NEWS";
}

export function guessResourceType(url: string | null): ResourceTypeKey {
  if (!url) return "ARTICLE";
  if (/youtube\.com|youtu\.be|vimeo\.com/i.test(url)) return "VIDEO";
  if (/github\.com|gitlab\.com/i.test(url)) return "REPO";
  if (/\bdocs?\b|developers?\./i.test(url)) return "DOCS";
  return "ARTICLE";
}

export function basicNote(raw: string) {
  const lines = raw.split("\n").map((l) => l.replace(/^[-•*#>\s]+/, "").trim()).filter(Boolean);
  const bullets = sentences(raw, 6);
  return {
    title: truncate(lines[0] ?? "Untitled note", 90),
    formattedSummary: bullets.length ? bullets : lines.slice(0, 5).map((l) => truncate(l, 200)),
    tags: extractTools(raw).map((t) => t.toLowerCase()),
  };
}
