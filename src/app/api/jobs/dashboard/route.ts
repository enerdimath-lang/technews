import { privateRoute } from "@/modules/shared/api";
import { getDashboard } from "@/modules/outreach/service";

export const GET = privateRoute(async () => Response.json(await getDashboard()));
