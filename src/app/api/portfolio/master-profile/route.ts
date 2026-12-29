import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { masterProfileSchema } from "@/modules/portfolio/masterProfile";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";

/** Saves the master profile that tailored resumes are built from. Anything outside the known fields is dropped. */
export const PUT = privateRoute(async (request) => {
  const { masterProfile } = await readJson(request, z.object({ masterProfile: masterProfileSchema }));
  await db().profile.upsert({ where: { id: "me" }, create: { id: "me", resumeSummary: masterProfile.summary || DEFAULT_RESUME_SUMMARY, masterProfile }, update: { masterProfile } });
  return Response.json({ ok: true });
});
