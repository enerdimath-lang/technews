import db from '../db.ts';
import type { Lesson } from './lesson.ts';
import { FDE } from './tracks/fde.ts';
import { SEO } from './tracks/seo.ts';
import { EMAIL } from './tracks/email.ts';

/** The three cards of each day, in the order they are shown. One hour each. */
export const TRACKS = ['FDE_AI_Systems', 'SEO_Marketing', 'KumoMTA_Infra'] as const;
const LESSONS: Record<(typeof TRACKS)[number], Lesson[]> = { FDE_AI_Systems: FDE, SEO_Marketing: SEO, KumoMTA_Infra: EMAIL };

/** A search link cannot go dead the way a single video can. */
const videoSearch = (words: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`;

export const LEARNING_PLAN = TRACKS.flatMap(track => LESSONS[track].map((l, i) => ({
  day: i + 1, track, topic: l.topic, doc: l.doc, video: videoSearch(l.video), task: l.task, speak: l.speak, summary: l.summary, quiz: l.quiz
})));

/** Refreshes lesson text on every run. Never touches progress, time spent or notes. */
export async function seedLearningPlan(): Promise<void> {
  await db.query(`
    INSERT INTO daily_learning_plan (day_number, track, topic_title, doc_url, video_url, practical_task, english_pitch_prompt, summary_notes, quiz)
    SELECT day, track, topic, doc, video, task, speak, summary, quiz
    FROM jsonb_to_recordset($1::jsonb) AS t(day int, track text, topic text, doc text, video text, task text, speak text, summary jsonb, quiz jsonb)
    ON CONFLICT (day_number, track) DO UPDATE SET topic_title = EXCLUDED.topic_title, doc_url = EXCLUDED.doc_url,
      video_url = EXCLUDED.video_url, practical_task = EXCLUDED.practical_task, english_pitch_prompt = EXCLUDED.english_pitch_prompt,
      summary_notes = EXCLUDED.summary_notes, quiz = EXCLUDED.quiz`,
    [JSON.stringify(LEARNING_PLAN)]);
}
