import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { setCompanyStatus, statusSchema } from "@/modules/outreach/service";

/** {"status": "replied" | "interview_booked" | "completed_closed" | "skipped", "notes"?: string} */
export const PATCH = privateRoute<IdContext>(async (request, { params }) => Response.json(await setCompanyStatus(await uuidParam(params), await readJson(request, statusSchema))));
