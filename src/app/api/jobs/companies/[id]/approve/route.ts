import { privateRoute, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { approveCompanies } from "@/modules/outreach/service";

export const POST = privateRoute<IdContext>(async (_request, { params }) => Response.json(await approveCompanies([await uuidParam(params)])));
