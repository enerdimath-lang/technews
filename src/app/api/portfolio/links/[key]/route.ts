import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { safeUrl } from "@/modules/shared/text";
import { PROJECTS } from "@/modules/portfolio/projects";

const link = z.string().trim().max(2000);

export const PUT = privateRoute<{ params: Promise<{ key: string }> }>(async (request, { params }) => {
  const { key } = await params;
  if (!PROJECTS.some((p) => p.key === key)) throw new ApiError(404, "That project does not exist.");
  const body = await readJson(request, z.object({ demoUrl: link, repoUrl: link }));
  const clean = (value: string, name: string) => {
    if (!value) return null;
    const url = safeUrl(value);
    if (!url) throw new ApiError(400, `The ${name} link must start with http:// or https://`);
    return url;
  };
  const data = { demoUrl: clean(body.demoUrl, "demo"), repoUrl: clean(body.repoUrl, "GitHub") };
  await db().projectLink.upsert({ where: { key }, create: { key, ...data }, update: data });
  return Response.json({ ok: true });
});
