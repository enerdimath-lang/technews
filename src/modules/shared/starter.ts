import { SAMPLE_SOURCE, TRACKS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { ROADMAP_ITEMS } from "@/modules/growth/roadmap";
import { TARGET_SOURCE, targetOpportunities } from "@/integrations/target-startups";
import { sampleNews } from "@/modules/news/samples";
import { sampleOpportunities } from "@/modules/opportunities/samples";

/**
 * Fills an empty database so every tab has something to show before the first
 * sync and before any API key is set. Safe to run again: it only adds rows to
 * tables that are empty, and never touches rows you have changed.
 */
export async function seedStarterContent() {
  const [roadmap, synced, news, jobs, notes] = await Promise.all([
    db().learningItem.count({ where: { track: { in: [...TRACKS] } } }),
    db().cronRunLog.count({ where: { itemsSaved: { gt: 0 } } }),
    db().newsItem.count(),
    db().opportunity.count({ where: { source: { not: TARGET_SOURCE } } }),
    db().briefingNote.count(),
  ]);
  const added = { roadmap: 0, news: 0, opportunities: 0, targets: 0 };
  // Stable ids and unique links: running this again adds only the companies that are missing.
  const targets = targetOpportunities();
  const present = await db().opportunity.count({ where: { id: { in: targets.map((t) => t.id!) } } });
  if (present < targets.length) added.targets = (await db().opportunity.createMany({ data: targets, skipDuplicates: true })).count;
  if (roadmap === 0) added.roadmap = (await db().learningItem.createMany({ data: ROADMAP_ITEMS, skipDuplicates: true })).count;
  if (synced === 0) {
    if (news === 0) added.news = (await db().newsItem.createMany({ data: sampleNews(), skipDuplicates: true })).count;
    if (jobs === 0) added.opportunities = (await db().opportunity.createMany({ data: sampleOpportunities(), skipDuplicates: true })).count;
    if (notes === 0) {
      await db().briefingNote.createMany({
        data: [{
          id: "sample-note-1", title: "How to use saved notes", source: SAMPLE_SOURCE, tags: ["getting started"],
          rawContent: "Paste any AI summary, link or idea with the Paste a note button.\nConnect your phone with the steps in README.md.",
          formattedSummary: ["Paste any AI summary, link or idea with the Paste a note button.", "Connect your phone with the steps in README.md."],
        }],
        skipDuplicates: true,
      });
    }
  }
  return added;
}

let ready: Promise<void> | undefined;

/** Runs the check once per server instance. A failure is logged and tried again on the next request. */
export function ensureStarterContent() {
  return (ready ??= seedStarterContent().then(
    (added) => {
      if (added.roadmap || added.news || added.opportunities || added.targets) log.info("starter.seeded", added);
    },
    (error) => {
      ready = undefined;
      log.warn("starter.seed_failed", { error });
    },
  ));
}
