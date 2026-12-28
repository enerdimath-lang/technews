/** One day of one learning track. Everything here is shown on the lesson card. */
export interface Lesson {
  topic: string;
  /** Official documentation page (https). */
  doc: string;
  /** YouTube search words. Turned into a search link, so it can never go dead. */
  video: string;
  /** Five plain-English notes, written to be read aloud on a phone. */
  summary: [string, string, string, string, string];
  /** Something to build or do in the hour. */
  task: string;
  /** One interview self-check question. `answer` is the index of the right option. */
  quiz: { q: string; options: [string, string, string]; answer: 0 | 1 | 2; why: string };
  /** A 60-second English speaking prompt. */
  speak: string;
}
