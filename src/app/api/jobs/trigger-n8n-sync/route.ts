import { privateRoute } from "@/modules/shared/api";
import { triggerCollector } from "@/modules/outreach/service";

export const POST = privateRoute(async () => Response.json(await triggerCollector()));
