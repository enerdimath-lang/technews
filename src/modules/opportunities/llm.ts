import { z } from "zod";
import { COMPANY_SIZE_KEYS, ROLE_TYPE_KEYS } from "@/modules/shared/constants";
import { askJson, batchSchema, isLlmConfigured, rowsById, tags, text } from "@/modules/shared/llm";
import { MY_PROFILE } from "@/modules/shared/profile";
import { truncate } from "@/modules/shared/text";
import { basicJobScore, boostForSize, extractContact, labelledRoleType } from "@/modules/opportunities/heuristics";

// ---------- Jobs ----------

export type JobInput = { title: string; company: string; location: string; description: string; source: string };

const jobRow = z.object({
  id: z.coerce.number(),
  title: text(140),
  company: text(80),
  location: text(80),
  roleType: z.enum(ROLE_TYPE_KEYS),
  salaryOrRate: z.string().trim().nullish().transform((s) => (s ? truncate(s, 60) : null)),
  matchScore: z.coerce.number().min(0).max(100),
  matchReason: text(220),
  skillsMatched: tags(6),
  companySizeTag: z.enum(COMPANY_SIZE_KEYS).nullish().catch(null),
});

const JOB_PROMPT = `You match job and freelance listings to one candidate:
${MY_PROFILE}

For every input item return {"items":[{"id","title","company","location","roleType","salaryOrRate","matchScore","matchReason","skillsMatched","companySizeTag"}]}.
- title: the role itself, e.g. "Senior Full-Stack Engineer". If several roles are listed, pick the best fit.
- location: short form such as "Remote (Global)", "Remote (US only)", "Hyderabad", "India" or "Berlin".
- roleType: FULL_TIME, FREELANCE, CONTRACT or PART_TIME.
- salaryOrRate: exactly as stated, or null.
- matchScore 1-100: 80+ means core skills are the main requirement and an India-based person can do it; 50-79 a partial skill match; below 40 a different job family. Subtract 25 or more if it needs residence, citizenship or on-site work outside India.
- matchReason: 1 line, honest about the biggest fit and any blocker.
- skillsMatched: only candidate skills the listing actually asks for.
- companySizeTag: SMALL_STARTUP (about 5-50 people, seed or Series A, recent YC), MID_SIZE, ENTERPRISE, or null if unclear. Company size must not affect matchScore.`;

export async function scoreJobs(items: JobInput[]) {
  let rows = new Map<number, z.infer<typeof jobRow>>();
  let error: string | null = null;
  if (isLlmConfigured()) {
    try {
      const input = items.map((j, id) => ({ id, title: j.title, company: j.company, location: j.location, text: truncate(j.description, 1500) }));
      rows = rowsById((await askJson(JOB_PROMPT, { items: input }, batchSchema)).items, jobRow);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const results = items.map((job, id) => {
    const basic = basicJobScore(job);
    // Contacts always come from the listing text itself, never from the model.
    const contactInfo = extractContact(job.description);
    const row = rows.get(id);
    if (!row) {
      return {
        ...basic,
        title: job.title, company: job.company, location: job.location, salaryOrRate: null as string | null,
        contactInfo, matchScore: boostForSize(basic.matchScore, basic.companySizeTag), aiProcessed: false,
      };
    }
    const { id: _id, ...fields } = row;
    const companySizeTag = fields.companySizeTag ?? basic.companySizeTag;
    return { ...fields, roleType: labelledRoleType(job.description) ?? fields.roleType, companySizeTag, contactInfo, matchScore: boostForSize(fields.matchScore, companySizeTag), aiProcessed: true };
  });
  return { results, error };
}
