import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { safeUrl } from "@/modules/shared/text";
import { draftLinkedInNote } from "@/modules/linkedin/note";
import { TARGET_SOURCE, TARGET_TRACKS, targetById } from "@/integrations/target-startups";

export const maxDuration = 120;

const input = z.object({
  // Drafting from an opportunity card fills company and role from the listing.
  opportunityId: z.string().min(1).optional(),
  name: z.string().trim().max(100).default(""),
  company: z.string().trim().max(120).default(""),
  role: z.string().trim().max(160).default(""),
  profileUrl: z.string().trim().max(500).optional(),
  context: z.string().trim().max(500).default(""),
});

/** Drafts a connection note and saves it as a draft, so nothing is lost if the dialog is closed. */
export const POST = privateRoute(async (request) => {
  const data = await readJson(request, input);
  const job = data.opportunityId ? await db().opportunity.findUniqueOrThrow({ where: { id: data.opportunityId }, select: { id: true, source: true, title: true, company: true, skillsMatched: true } }) : null;
  // A target company has no listing: the note leads with the project of its domain.
  const target = job?.source === TARGET_SOURCE ? targetById(job.id) : null;
  const company = data.company || job?.company || "";
  if (!company) throw new ApiError(400, "Add the company.");
  const profileUrl = safeUrl(data.profileUrl);
  if (data.profileUrl && !profileUrl) throw new ApiError(400, "The profile link must start with http:// or https://");
  const role = data.role || (target ? "" : job?.title) || "";
  const context = data.context || (target ? target.domainFocus : job ? job.skillsMatched.join(", ") : "");
  const { note, ai } = await draftLinkedInNote({ name: data.name, company, role, context, lead: target ? TARGET_TRACKS[target.track].project : undefined });
  const row = await db().linkedInConnection.create({ data: { name: data.name, company, role, context, profileUrl, note, opportunityId: data.opportunityId } });
  return Response.json({ ...row, ai }, { status: 201 });
});
