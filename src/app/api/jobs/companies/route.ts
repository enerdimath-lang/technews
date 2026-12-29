import { privateRoute } from "@/modules/shared/api";
import { COMPANY_STATUS_KEYS, REGION_KEYS, TRACK_KEYS } from "@/modules/outreach/constants";
import { SIZE_LABELS } from "@/modules/outreach/importer";
import { listCompanies } from "@/modules/outreach/service";
import { textParam } from "@/modules/shared/params";

const PAGE = 25;

/** ?targetTrack=&region=&size=&status=&search=&page= */
export const GET = privateRoute(async (request) => {
  const params = new URL(request.url).searchParams;
  const get = (name: string) => textParam(params.get(name) ?? undefined);
  const page = Math.max(1, Math.floor(Number(get("page"))) || 1);
  const { items, total } = await listCompanies({
    targetTrack: TRACK_KEYS.find((k) => k === get("targetTrack")),
    region: REGION_KEYS.find((k) => k === get("region")),
    status: COMPANY_STATUS_KEYS.find((k) => k === get("status")),
    companySize: [...SIZE_LABELS, "unknown"].find((k) => k === get("size")),
    search: get("search"),
    take: PAGE,
    skip: (page - 1) * PAGE,
  });
  return Response.json({ items, total, page, pages: Math.max(1, Math.ceil(total / PAGE)) });
});
