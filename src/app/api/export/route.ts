import { ApiError, privateRoute } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { collectExport, CSV_TABLES, toCsv } from "@/modules/shared/export";
import { log } from "@/modules/shared/logger";

const download = (body: string, type: string, filename: string) =>
  new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });

/**
 * A portable backup of everything you entered.
 *   /api/export                          one JSON file with every table
 *   /api/export?format=csv&table=wins    one table as CSV (see CSV_TABLES)
 *   add &all=1 to include listings you have not acted on
 */
export const GET = privateRoute(async (request) => {
  const query = new URL(request.url).searchParams;
  const format = query.get("format") ?? "json";
  const data = await collectExport(query.get("all") === "1");
  const stamp = istDay();
  if (format === "json") {
    log.info("export.downloaded", { format, opportunities: data.opportunities.length });
    return download(JSON.stringify(data, null, 2), "application/json", `command-center-${stamp}.json`);
  }
  if (format !== "csv") throw new ApiError(400, "format must be json or csv.");
  const table = CSV_TABLES.find((t) => t === (query.get("table") ?? "opportunities"));
  if (!table) throw new ApiError(400, `table must be one of: ${CSV_TABLES.join(", ")}.`);
  log.info("export.downloaded", { format, table, rows: data[table].length });
  return download(toCsv(data[table]), "text/csv", `command-center-${table}-${stamp}.csv`);
});
