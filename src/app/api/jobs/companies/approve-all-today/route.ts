import { privateRoute } from "@/modules/shared/api";
import { approveCompanies } from "@/modules/outreach/service";

/** Approves every ready draft, up to what is left of today's limit, and schedules each in its company's local morning. */
export const POST = privateRoute(async () => Response.json(await approveCompanies()));
