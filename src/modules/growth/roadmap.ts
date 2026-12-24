import { TRACKS } from "@/modules/shared/constants";

const [WEBHOOKS, SQL, AGENTS, OPS, DISCOVERY] = TRACKS;

type Step = [slug: string, track: string, title: string, type: "DOCS" | "REPO" | "ARTICLE" | "PROJECT", url: string | null, minutes: number, tags: string[]];

/** The FDE skill roadmap. Every link goes to official documentation or the original source. */
const STEPS: Step[] = [
  ["stripe-webhooks", WEBHOOKS, "Receive webhooks safely: signatures, retries and fast replies", "DOCS", "https://docs.stripe.com/webhooks", 45, ["webhooks"]],
  ["idempotent-requests", WEBHOOKS, "Idempotent requests: make a retry safe", "DOCS", "https://docs.stripe.com/api/idempotent_requests", 20, ["api design"]],
  ["twilio-security", WEBHOOKS, "Validate that a webhook really came from Twilio", "DOCS", "https://www.twilio.com/docs/usage/webhooks/webhooks-security", 30, ["hmac"]],
  ["http-retry-after", WEBHOOKS, "HTTP 429 and Retry-After: back off the way servers ask", "DOCS", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After", 15, ["http"]],
  ["sre-slo", WEBHOOKS, "Google SRE book: Service Level Objectives", "DOCS", "https://sre.google/sre-book/service-level-objectives/", 45, ["reliability"]],
  ["pg-explain", SQL, "PostgreSQL: read a query plan with EXPLAIN", "DOCS", "https://www.postgresql.org/docs/current/using-explain.html", 45, ["postgres"]],
  ["pg-skip-locked", SQL, "PostgreSQL: SELECT ... FOR UPDATE SKIP LOCKED for job queues", "DOCS", "https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE", 30, ["queues"]],
  ["pg-copy", SQL, "PostgreSQL COPY: load large files quickly", "DOCS", "https://www.postgresql.org/docs/current/sql-copy.html", 30, ["etl"]],
  ["pg-rls", SQL, "PostgreSQL row-level security policies", "DOCS", "https://www.postgresql.org/docs/current/ddl-rowsecurity.html", 45, ["multi-tenant"]],
  ["prisma-migrate", SQL, "Prisma Migrate: develop, deploy and fix a failed migration", "DOCS", "https://www.prisma.io/docs/orm/prisma-migrate", 45, ["migrations"]],
  ["agents-patterns", AGENTS, "Building effective agents: workflows or agents?", "ARTICLE", "https://www.anthropic.com/research/building-effective-agents", 45, ["agents"]],
  ["tool-use", AGENTS, "Tool use: let a model call your APIs", "DOCS", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview", 45, ["tools"]],
  ["mcp-intro", AGENTS, "Model Context Protocol: what it is and how servers work", "DOCS", "https://modelcontextprotocol.io/docs/getting-started/intro", 30, ["mcp"]],
  ["evals", AGENTS, "Define success criteria and build evaluations", "DOCS", "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests", 45, ["evals"]],
  ["structured-outputs", AGENTS, "Structured outputs: JSON you can validate", "DOCS", "https://developers.openai.com/api/docs/guides/structured-outputs", 30, ["json schema"]],
  ["docker-start", OPS, "Docker: build and run your first image", "DOCS", "https://docs.docker.com/get-started/", 60, ["docker"]],
  ["compose", OPS, "Docker Compose: run an app with its database", "DOCS", "https://docs.docker.com/compose/", 45, ["docker"]],
  ["systemd", OPS, "systemd services: keep a process running on a server", "DOCS", "https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html", 45, ["linux"]],
  ["journalctl", OPS, "journalctl: read a service's logs", "DOCS", "https://www.freedesktop.org/software/systemd/man/latest/journalctl.html", 20, ["linux", "logs"]],
  ["ssh", OPS, "OpenSSH: keys, config files and port forwarding", "DOCS", "https://www.openssh.org/manual.html", 30, ["linux"]],
  ["discovery-problem", DISCOVERY, "Practice: write the five questions you ask before quoting any project", "PROJECT", null, 30, ["questions"]],
  ["discovery-sre-postmortem", DISCOVERY, "Google SRE book: postmortem culture, for explaining incidents to customers", "DOCS", "https://sre.google/sre-book/postmortem-culture/", 30, ["communication"]],
  ["discovery-diataxis", DISCOVERY, "Diataxis: write documentation a customer can follow", "DOCS", "https://diataxis.fr/", 30, ["docs"]],
  ["discovery-scope", DISCOVERY, "Practice: turn one vague request into a one-page scope with in, out and done", "PROJECT", null, 45, ["scoping"]],
  ["discovery-demo", DISCOVERY, "Practice: record a five-minute demo of one project for a non-technical viewer", "PROJECT", null, 45, ["demo"]],
];

export const ROADMAP_ITEMS = STEPS.map(([slug, track, title, resourceType, url, estimatedMinutes, tags], sortOrder) => ({
  id: `roadmap-${slug}`, track, title, resourceType, url, estimatedMinutes, tags, sortOrder,
}));
