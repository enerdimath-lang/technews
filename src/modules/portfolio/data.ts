import { db } from "@/modules/shared/db";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";
import { DEFAULT_MASTER_PROFILE, parseMasterProfile, type MasterProfile } from "@/modules/portfolio/masterProfile";
import { PROJECTS } from "@/modules/portfolio/projects";

/** The summary saved on the Portfolio tab, or the starting text from profile.ts. */
export async function getResumeSummary() {
  return (await db().profile.findUnique({ where: { id: "me" } }))?.resumeSummary ?? DEFAULT_RESUME_SUMMARY;
}

/**
 * The verified facts every tailored resume is built from: what you saved on the Portfolio tab,
 * or the starting profile with your current resume summary.
 */
export async function getMasterProfile(): Promise<{ profile: MasterProfile; saved: boolean }> {
  const row = await db().profile.findUnique({ where: { id: "me" } });
  const saved = row?.masterProfile ? parseMasterProfile(row.masterProfile) : null;
  return saved ? { profile: saved, saved: true } : { profile: { ...DEFAULT_MASTER_PROFILE, summary: row?.resumeSummary ?? DEFAULT_MASTER_PROFILE.summary }, saved: false };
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
