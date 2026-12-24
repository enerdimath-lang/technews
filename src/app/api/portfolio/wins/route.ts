import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";

const input = z.object({
  title: z.string().trim().min(1, "Add a title.").max(160),
  project: z.string().trim().max(80).default(""),
  problem: z.string().trim().min(1, "Describe the problem.").max(2000),
  fix: z.string().trim().min(1, "Describe the fix.").max(2000),
  impact: z.string().trim().min(1, "Describe the result.").max(2000),
  day: z.iso.date().optional(),
});

export const POST = privateRoute(async (request) => {
  const { day = istDay(), ...data } = await readJson(request, input);
  const row = await db().win.create({ data: { ...data, day } });
  return Response.json({ id: row.id }, { status: 201 });
});
