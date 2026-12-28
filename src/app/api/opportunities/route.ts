import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { MANUAL_SOURCE, ROLE_TYPE_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { safeUrl } from "@/modules/shared/text";
import { scoreJobs } from "@/modules/opportunities/llm";

export const maxDuration = 120;

const input = z.object({
  title: z.string().trim().min(1, "Add a title.").max(200),
  company: z.string().trim().min(1, "Add a company or client name.").max(100),
  url: z.string().trim().max(2000).optional(),
  roleType: z.enum(ROLE_TYPE_KEYS),
  location: z.string().trim().max(80).optional(),
  description: z.string().trim().max(5000).optional(),
  alreadySent: z.boolean().optional(),
});

/** A lead you found yourself: a referral, a LinkedIn post, a client message. It is scored like every other listing. */
export const POST = privateRoute(async (request) => {
  const { alreadySent, ...data } = await readJson(request, input);
  const url = safeUrl(data.url);
  if (data.url && !url) throw new ApiError(400, "The link must start with http:// or https://");
  if (url && (await db().opportunity.findUnique({ where: { url } }))) throw new ApiError(409, "That link is already in your list.");
  const job = { title: data.title, company: data.company, location: data.location || "Remote", description: `${data.roleType.toLowerCase().replace("_", " ")}\n${data.description || data.title}`, source: MANUAL_SOURCE };
  const scored = (await scoreJobs([job])).results[0]!;
  const row = await db().opportunity.create({
    // What you typed wins over what the scorer guessed from it.
    data: { ...job, ...scored, title: data.title, company: data.company, location: job.location, roleType: data.roleType, url, postedAt: new Date(), ...(alreadySent ? { status: "APPLIED", appliedAt: new Date() } : { status: "SAVED" }) },
  });
  return Response.json({ id: row.id }, { status: 201 });
});
