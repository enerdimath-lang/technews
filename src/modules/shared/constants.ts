export const CATEGORIES = {
  AI_MODELS: { label: "AI & Models", tone: "violet" },
  DEV_TOOLS: { label: "Dev Tools", tone: "blue" },
  CYBERSECURITY: { label: "Cybersecurity", tone: "red" },
  MARKETING_SEO: { label: "Marketing & SEO", tone: "amber" },
  INDIA_TECH: { label: "Indian Tech", tone: "blue" },
  HYD_AP_INDIA: { label: "Hyderabad & AP", tone: "green" },
} as const;
export type CategoryKey = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as [CategoryKey, ...CategoryKey[]];

export const ROLE_TYPES = {
  FULL_TIME: "Full-time",
  FREELANCE: "Freelance",
  CONTRACT: "Contract",
  PART_TIME: "Part-time",
} as const;
export type RoleTypeKey = keyof typeof ROLE_TYPES;
export const ROLE_TYPE_KEYS = Object.keys(ROLE_TYPES) as [RoleTypeKey, ...RoleTypeKey[]];

export const COMPANY_SIZES = {
  SMALL_STARTUP: "Small startup",
  MID_SIZE: "Mid-size",
  ENTERPRISE: "Enterprise",
} as const;
export type CompanySizeKey = keyof typeof COMPANY_SIZES;
export const COMPANY_SIZE_KEYS = Object.keys(COMPANY_SIZES) as [CompanySizeKey, ...CompanySizeKey[]];

export const OPPORTUNITY_STATUSES = {
  NEW: "New",
  SAVED: "Saved",
  APPLIED: "Applied",
  FOLLOW_UP: "Follow-Up",
  INTERVIEWING: "Interview",
  ARCHIVED: "Archived",
} as const;
export type OpportunityStatusKey = keyof typeof OPPORTUNITY_STATUSES;
export const OPPORTUNITY_STATUS_KEYS = Object.keys(OPPORTUNITY_STATUSES) as [OpportunityStatusKey, ...OpportunityStatusKey[]];

export const CONNECTION_STATUSES = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REPLIED: "Replied",
} as const;
export type ConnectionStatusKey = keyof typeof CONNECTION_STATUSES;
export const CONNECTION_STATUS_KEYS = Object.keys(CONNECTION_STATUSES) as [ConnectionStatusKey, ...ConnectionStatusKey[]];

export const LEARNING_STATUSES = {
  TO_LEARN: "To learn",
  IN_PROGRESS: "In progress",
  COMPLETED: "Built / completed",
} as const;
export type LearningStatusKey = keyof typeof LEARNING_STATUSES;
export const LEARNING_STATUS_KEYS = Object.keys(LEARNING_STATUSES) as [LearningStatusKey, ...LearningStatusKey[]];

export const RESOURCE_TYPES = {
  VIDEO: "Video",
  REPO: "Repo",
  DOCS: "Docs",
  ARTICLE: "Article",
  PROJECT: "Build project",
} as const;
export type ResourceTypeKey = keyof typeof RESOURCE_TYPES;
export const RESOURCE_TYPE_KEYS = Object.keys(RESOURCE_TYPES) as [ResourceTypeKey, ...ResourceTypeKey[]];

/** The FDE skill roadmap, in the order it is shown. */
export const TRACKS = [
  "Webhooks & API Reliability",
  "SQL, ETL & Migrations",
  "LLM Agents & Evals",
  "Docker & Linux Ops",
  "Client Discovery",
] as const;
export const SAVED_TRACK = "Saved from my radar";

/** Length of one speaking drill. */
export const DRILL_SECONDS = 120;
/** An application or pitch with no reply after this many days gets a "Follow Up Today" badge. */
export const FOLLOW_UP_AFTER_DAYS = 3;
/** Source of leads you add by hand. */
export const MANUAL_SOURCE = "Added by me";
export const TELEGRAM_SOURCE = "Telegram";
/** Rows created by the seed script carry this source and are cleared by the first successful sync. */
export const SAMPLE_SOURCE = "Sample";
