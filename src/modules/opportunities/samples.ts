import type { Prisma } from "@/generated/prisma/client";
import { SAMPLE_SOURCE } from "@/modules/shared/constants";

/** Sample rows show how scoring, pitches and status tracking look. The first successful sync removes untouched ones. */
export const sampleOpportunities = (): Prisma.OpportunityCreateManyInput[] => [
  {
    id: "sample-job-1", title: "Sample: Forward Deployed Engineer, AI agents", company: "Example startup", source: SAMPLE_SOURCE, roleType: "FULL_TIME", location: "Remote (Global)",
    description: "Example listing. Work with customers to ship AI agents and API integrations in Node.js and TypeScript. Webhooks, PostgreSQL, LLM workflows.",
    matchScore: 94, matchReason: "Shows how a strong match with a small team looks.",
    skillsMatched: ["Forward Deployed Engineer", "Node.js", "AI Agents / RAG / MCP"], companySizeTag: "SMALL_STARTUP", contactInfo: "founder@example.com", postedAt: new Date(),
  },
  {
    id: "sample-job-2", title: "Sample: Email deliverability engineer (KumoMTA)", company: "Example sender", source: SAMPLE_SOURCE, roleType: "CONTRACT", location: "Remote (India)",
    description: "Example listing. Run KumoMTA, manage DKIM, SPF and DMARC, watch bounces and protect sender reputation.",
    matchScore: 88, matchReason: "Shows how an email infrastructure contract looks. Press Draft pitch to see Mobius Mailer used as proof.",
    skillsMatched: ["Email Infrastructure"], companySizeTag: "MID_SIZE", postedAt: new Date(),
  },
  {
    id: "sample-job-3", title: "Sample: Technical SEO automation for a Shopify store", company: "u/example_client", source: SAMPLE_SOURCE, roleType: "FREELANCE", location: "Remote", salaryOrRate: "$40/hr",
    description: "Example freelance post. Automate SEO audits, fix crawl issues and connect Search Console and GA4 reporting.",
    matchScore: 76, matchReason: "Shows how a freelance lead looks. Marking it Applied counts as a pitch sent.",
    skillsMatched: ["SEO / Growth Engineering"], postedAt: new Date(),
  },
];
