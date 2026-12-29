import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { SOURCE_KEYS } from "@/modules/outreach/constants";
import { csvToLeads } from "@/modules/outreach/importer";
import { importCompanies } from "@/modules/outreach/service";

// The site check and the drafts for each new company.
export const maxDuration = 300;

/** Body {"csv": "<file text>", "source"?}. Companies already in the pipeline are skipped, and addresses the file marks as guessed are left out. */
export const POST = privateRoute(async (request) => {
  const { csv, source } = await readJson(request, z.object({ csv: z.string().min(1).max(500_000), source: z.enum(SOURCE_KEYS).default("manual") }));
  const parsed = csvToLeads(csv, source, 200);
  const result = parsed.leads.length ? await importCompanies(parsed.leads, { audit: true }) : null;
  return Response.json({ ...result, rowsRead: parsed.leads.length, skipped: parsed.skipped.slice(0, 20), skippedCount: parsed.skipped.length, guessedEmailsDropped: parsed.guessedEmailsDropped, columns: parsed.columns });
});
