import { db } from "@/modules/shared/db";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";
import { PROJECTS } from "@/modules/portfolio/projects";

/** The summary saved on the Portfolio tab, or the starting text from profile.ts. */
export async function getResumeSummary() {
  return (await db().profile.findUnique({ where: { id: "me" } }))?.resumeSummary ?? DEFAULT_RESUME_SUMMARY;
}

/** Each project with the links you saved. An empty saved link hides the default one. */
export async function getProjectsWithLinks() {
  const saved = new Map((await db().projectLink.findMany()).map((link) => [link.key, link]));
  return PROJECTS.map(({ matches: _matches, ...project }) => {
    const link = saved.get(project.key);
    return { ...project, demoUrl: link?.demoUrl ?? null, repoUrl: link ? link.repoUrl : project.defaultRepoUrl };
  });
}

export type ProjectWithLinks = Awaited<ReturnType<typeof getProjectsWithLinks>>[number];
