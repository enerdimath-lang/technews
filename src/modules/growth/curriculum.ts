import { MODULE_NOTES, type ModuleNotes } from "@/modules/growth/curriculumNotes";
import { EMAIL_SECTIONS, SEO_SECTIONS } from "@/modules/growth/curriculumTracks";

/**
 * The Master Forward Deployed AI Engineer curriculum, compressed into a 16-week plan.
 * The curriculum lives here in code; PostgreSQL only stores which items are ticked,
 * the study sessions and the chosen pace. Safe to import in the browser.
 *
 * Item ids are built from the position of a topic or assignment inside its module,
 * so add new ones at the END of a list: inserting in the middle would move existing ticks.
 */
export type Resource = { label: string; url: string };
export type CurriculumModule = {
  id: string;
  /** "0.1", "Week 1", "Weeks 3-4" or "Bonus": shown on the card. */
  label: string;
  /** First and last week of the 16-week plan, or null for work outside it. */
  weeks: [number, number] | null;
  title: string;
  summary: string;
  /** Estimated hours of study and building. */
  hours: number;
  topics: string[];
  assignments: string[];
  resources: Resource[];
  /** YouTube tutorials. These are search links, so they keep working when a single video is taken down. */
  videos: Resource[];
  /** Simple-English running notes and interview answers, from curriculumNotes.ts. */
  notes: ModuleNotes;
};
export type CurriculumSection = { id: string; title: string; when: string; blurb: string; modules: CurriculumModule[] };
/** A section as it is written in the data files, before its modules get their notes. */
export type RawSection = Omit<CurriculumSection, "modules"> & { modules: Omit<CurriculumModule, "notes">[] };

/** Attaches each module's notes. A module without notes is a mistake, so it fails loudly. */
function withNotes(sections: RawSection[]): CurriculumSection[] {
  return sections.map((section) => ({
    ...section,
    modules: section.modules.map((m) => {
      const notes = MODULE_NOTES[m.id];
      if (!notes) throw new Error(`curriculumNotes.ts has no notes for module "${m.id}".`);
      return { ...m, notes };
    }),
  }));
}

export const PLAN_WEEKS = 16;

const r = (label: string, url: string): Resource => ({ label, url });
const yt = (label: string, search: string): Resource => ({ label, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(search)}` });

const FDE_SECTIONS: RawSection[] = [
  {
    id: "foundations",
    title: "Section 0: Foundations and basics recap",
    when: "Start here, before week 1",
    blurb: "A fast refresher. If a topic is already solid, tick it and move on: the point is to find the gaps, not to re-read what you know.",
    modules: [
      {
        videos: [yt("Codebasics: Python for beginners", "codebasics python tutorial for beginners playlist")],
        id: "f-programming", label: "0.1", weeks: null, hours: 3,
        title: "Programming fundamentals",
        summary: "The building blocks every later module assumes.",
        topics: [
          "Variables and data types (strings, numbers, booleans, lists, dictionaries)",
          "Loops and conditionals",
          "Functions: arguments, return values and scope",
          "Error handling with try/except (try/catch) and raising your own errors",
          "OOP basics: classes, objects, methods and when a plain function is enough",
        ],
        assignments: ["Write a small script that reads a JSON file, validates each record in a function, and reports bad records without crashing"],
        resources: [
          r("Python tutorial (official)", "https://docs.python.org/3/tutorial/"),
          r("Errors and exceptions (official)", "https://docs.python.org/3/tutorial/errors.html"),
          r("Classes (official)", "https://docs.python.org/3/tutorial/classes.html"),
        ],
      },
      {
        videos: [yt("Codebasics: SQL for beginners", "codebasics SQL tutorial for beginners")],
        id: "f-sql", label: "0.2", weeks: null, hours: 3,
        title: "SQL fundamentals",
        summary: "As an FDE you will constantly pull and inspect enterprise data.",
        topics: [
          "SELECT and WHERE: filter the rows you need",
          "JOIN: inner and left joins across two or three tables",
          "GROUP BY with COUNT, SUM and HAVING",
          "Reading a database schema: tables, keys and relationships",
          "Writing clean queries: named columns, aliases, one clause per line",
        ],
        assignments: ["Against any sample database, write five queries that each answer a business question, one of them with a JOIN and a GROUP BY"],
        resources: [
          r("PostgreSQL tutorial (official)", "https://www.postgresql.org/docs/current/tutorial.html"),
          r("SQLBolt interactive lessons", "https://sqlbolt.com/"),
          r("PostgreSQL SELECT reference", "https://www.postgresql.org/docs/current/sql-select.html"),
        ],
      },
      {
        videos: [yt("Codebasics: Git and GitHub", "codebasics git github tutorial for beginners")],
        id: "f-git", label: "0.3", weeks: null, hours: 3,
        title: "Git and GitHub workflow",
        summary: "Every assignment in this curriculum ends in a pushed repository.",
        topics: [
          "clone, add, commit and push",
          "Branching: create, switch, and keep a branch up to date",
          "Resolving a merge conflict by hand",
          "Raising a clean pull request: small diff, clear title, what and why",
        ],
        assignments: ["Create a conflict on purpose between two branches, resolve it, and merge through a pull request"],
        resources: [
          r("Pro Git book (free)", "https://git-scm.com/book/en/v2"),
          r("GitHub: about pull requests", "https://docs.github.com/en/pull-requests/reference/pull-requests"),
          r("GitHub: about merge conflicts", "https://docs.github.com/en/pull-requests/reference/merge-conflicts"),
        ],
      },
      {
        videos: [yt("Traversy Media: HTTP crash course", "traversy media http crash course"), yt("What is a REST API?", "what is a REST API explained for beginners")],
        id: "f-web", label: "0.4", weeks: null, hours: 3,
        title: "How the web and APIs work",
        summary: "You will go deep on APIs later; this is the vocabulary.",
        topics: [
          "The HTTP request and response lifecycle: method, URL, headers, body",
          "Status codes and what to do about each: 200, 400, 401, 403, 429, 500",
          "JSON payloads: reading and producing them",
          "REST APIs: resources, verbs and pagination",
          "Webhooks: the server calls you, so verify and reply fast",
        ],
        assignments: ["Call one public API with curl and with Python, and explain every header in the response out loud"],
        resources: [
          r("MDN: overview of HTTP", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview"),
          r("MDN: HTTP status codes", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status"),
          r("GitHub: about webhooks", "https://docs.github.com/en/webhooks/about-webhooks"),
        ],
      },
      {
        videos: [yt("Python debugging with pdb and VS Code", "python debugging tutorial pdb vs code breakpoints"), yt("Corey Schafer: Python logging", "corey schafer python logging tutorial")],
        id: "f-debugging", label: "0.5", weeks: null, hours: 3,
        title: "Debugging and log-reading habit",
        summary: "Read the error, log your way to the problem, search the documentation instead of guessing.",
        topics: [
          "Reading a stack trace systematically: bottom line first, then your own frames",
          "Structured logging: levels, context fields, one event per line",
          "Reproducing a bug with the smallest possible input",
          "Searching official documentation before changing code",
        ],
        assignments: ["Take one real error from your own project, write down the trace, the cause and the fix in five lines"],
        resources: [
          r("Python logging how-to (official)", "https://docs.python.org/3/howto/logging.html"),
          r("pdb, the Python debugger (official)", "https://docs.python.org/3/library/pdb.html"),
          r("MDN: what went wrong? Troubleshooting", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/What_went_wrong"),
        ],
      },
    ],
  },
  {
    id: "technical",
    title: "Section 1: Phase 1, technical skills",
    when: "Weeks 1 to 10",
    blurb: "Build and ship enterprise AI: Python, RAG, agents, ERP data, DevOps, LLMOps and system design. One project grows through the whole phase: the work-order tracker.",
    modules: [
      {
        videos: [yt("Codebasics: Python for AI", "codebasics python for AI tutorial"), yt("FastAPI full tutorial playlist", "fastapi full tutorial playlist pydantic")],
        id: "python-enterprise", label: "Week 1", weeks: [1, 1], hours: 14,
        title: "Python for enterprise AI: FastAPI, Pydantic, async",
        summary: "Python is in every FDE job posting. Start with a recap and finish with a real service that calls an LLM.",
        topics: [
          "Python syntax recap: loops, data types, functions, comprehensions",
          "FastAPI: route definitions, request and response models, background tasks, middleware",
          "Pydantic v2: schema definition, custom validators, nested models",
          "Structured error handling: HTTPException, custom exception handlers, consistent error bodies",
          "Secrets in .env files: never hardcode an API key",
          "Async basics: async def, await, and when it actually helps",
          "Calling an LLM API from Python (Groq or OpenRouter free tier)",
        ],
        assignments: [
          "Build a FastAPI work-order tracker with 4 endpoints (create, list, update status, get by ID), Pydantic models and proper error handling",
          "Add a /summarize endpoint that calls an LLM to summarise a work-order description, with the key loaded from .env",
          "Push it to GitHub with a README that explains how to run it",
        ],
        resources: [
          r("FastAPI tutorial (official)", "https://fastapi.tiangolo.com/tutorial/"),
          r("Pydantic v2 docs (official)", "https://docs.pydantic.dev/latest/"),
          r("Python asyncio (official)", "https://docs.python.org/3/library/asyncio.html"),
          r("Groq quickstart", "https://console.groq.com/docs/quickstart"),
          r("OpenRouter quickstart", "https://openrouter.ai/docs/quickstart"),
        ],
      },
      {
        videos: [yt("Codebasics: Claude Code tutorial", "codebasics claude code tutorial"), yt("Codebasics: Cursor tutorial", "codebasics cursor AI tutorial")],
        id: "ai-native-coding", label: "Week 2", weeks: [2, 2], hours: 8,
        title: "AI-native coding and code review discipline",
        summary: "An FDE who codes with AI is faster. An FDE who blindly trusts AI code fails in production. Reviewing AI code is now an interview skill.",
        topics: [
          "You own the code you ship, not the AI: build a testing layer around it",
          "Spec-first workflow: SDD, then an implementation plan, then execute step by step",
          "CLAUDE.md project conventions, skills and context management",
          "Pick one tool and go deep (Claude Code, Cursor, Copilot)",
          "Reading every diff: catching hallucinated APIs",
          "Reading every diff: catching weak error handling and missed edge cases",
          "Reading every diff: catching hardcoded secrets",
        ],
        assignments: [
          "Write a CLAUDE.md with 5 conventions (naming, error handling, folder structure, type hints, no hardcoded secrets), then add technician assignment and a validated priority field through AI",
          "Code review drill: have AI generate about 100 lines for a new feature, then find and fix at least 3 issues without AI help",
        ],
        resources: [
          r("Claude Code overview (official)", "https://code.claude.com/docs/en/overview"),
          r("Claude Code memory and CLAUDE.md (official)", "https://code.claude.com/docs/en/memory"),
          r("pytest: get started (official)", "https://docs.pytest.org/en/stable/getting-started.html"),
        ],
      },
      {
        videos: [yt("Codebasics: RAG basics", "codebasics RAG retrieval augmented generation tutorial"), yt("Codebasics: what is an LLM?", "codebasics what is LLM large language model explained")],
        id: "llm-rag", label: "Weeks 3-4", weeks: [3, 4], hours: 20,
        title: "LLM fundamentals and RAG",
        summary: "A large share of enterprise AI projects need some form of retrieval. Get the LLM basics clear first.",
        topics: [
          "The landscape: ML, deep learning, generative AI, agentic AI",
          "Transformers and how an LLM generates text one token at a time",
          "Temperature, top-p, top-k and the context window",
          "Ingestion: PDFs, Word SOPs and Excel exports into chunks",
          "Chunking strategies: fixed, recursive and semantic",
          "Embeddings and vector databases (ChromaDB, Qdrant, pgvector)",
          "Hybrid search: BM25 keyword plus semantic, then re-ranking",
          "Citation guardrails: grounding, source pages, and saying 'I don't know'",
          "Choosing a model on cost and latency, including open-source models",
        ],
        assignments: [
          "Build a question-answering system over 10 real PDFs (manuals, HR policies or contracts) that cites the source page",
          "Publish it as a GitHub repository or Kaggle notebook and share it on LinkedIn",
        ],
        resources: [
          r("3Blue1Brown: neural networks and transformers", "https://www.3blue1brown.com/?topic=neural-networks"),
          r("Hugging Face LLM course (free)", "https://huggingface.co/learn/llm-course/chapter1/1"),
          r("ChromaDB getting started (official)", "https://docs.trychroma.com/docs/overview/getting-started"),
          r("Qdrant documentation (official)", "https://qdrant.tech/documentation/"),
          r("pgvector (official repository)", "https://github.com/pgvector/pgvector"),
          r("Anthropic: contextual retrieval, BM25 and re-ranking", "https://www.anthropic.com/research/contextual-retrieval"),
        ],
      },
      {
        videos: [yt("Codebasics: agentic AI crash course", "codebasics agentic AI crash course langgraph"), yt("Codebasics: MCP and your first MCP server", "codebasics what is MCP build your first MCP server")],
        id: "agentic-ai", label: "Weeks 5-6", weeks: [5, 6], hours: 24,
        title: "Agentic AI, multi-agent systems and MCP",
        summary: "You will build agentic automations at the client site. Build them defensively: this is production code, not a demo.",
        topics: [
          "What an agent is: the ReAct loop of think, act, observe",
          "Tool calling: strict schemas, clear boundaries, structured JSON output",
          "Building an agent with LangChain",
          "LangGraph: state, nodes, conditional edges and memory persistence",
          "Multi-agent systems and multimodal agents",
          "Human-in-the-loop: interrupt when confidence is low or the action cannot be undone",
          "Model Context Protocol (MCP): the standard way to expose enterprise tools to agents",
          "Guardrails and evals: limit what an agent can do, and test it before a client does",
        ],
        assignments: [
          "Work-order triage agent: reads a complaint, checks the manual through your RAG system, decides priority and creates the work order through your API, all by tool calls",
          "Add a human-in-the-loop interrupt: below 85% confidence or priority P1 goes to 'needs review' instead of auto-creating",
          "3-agent RFQ validator in LangGraph: extract fields, validate against an approved vendor list, draft a recommendation and post it to a mock approval API",
          "Record a 5-minute demo explaining the agent's decision flow as if to a client's IT team",
        ],
        resources: [
          r("LangChain Academy: intro to LangGraph (free)", "https://academy.langchain.com/courses/intro-to-langgraph"),
          r("LangGraph docs (official)", "https://docs.langchain.com/oss/python/langgraph/overview"),
          r("Anthropic: building effective agents", "https://www.anthropic.com/research/building-effective-agents"),
          r("Model Context Protocol: introduction (official)", "https://modelcontextprotocol.io/docs/getting-started/intro"),
          r("MCP: build a server (official)", "https://modelcontextprotocol.io/docs/develop/build-server"),
          r("Claude tool use (official)", "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview"),
        ],
      },
      {
        videos: [yt("Traversy Media: REST API crash course", "traversy media REST API crash course"), yt("SAP OData API for beginners", "SAP OData API tutorial for beginners S/4HANA")],
        id: "erp-integration", label: "Week 7", weeks: [7, 7], hours: 10,
        title: "ERP and enterprise data integration",
        summary: "You will almost always build AI on top of an ERP. Learn the landscape and how data gets out.",
        topics: [
          "Systems of record: SAP, Oracle NetSuite, Microsoft Dynamics, Tally",
          "Master data versus transactional data",
          "SAP module map at a glance: PM, CS, MM, SD, HR and what each owns",
          "How data gets out: pre-built connectors, OData and REST APIs, MCP servers",
          "Enterprise API design: OAuth2 and API keys",
          "Rate limits, retries with backoff, and idempotency",
          "Data quality realities: duplicate masters, cryptic codes, stale data",
          "What to ask the client's IT team for: data dictionary, API catalogue, authorisations, sandbox access",
        ],
        assignments: [
          "Call API_EQUIPMENT in the SAP Business Accelerator Hub free sandbox and read functional location and maintenance plant",
          "Wrap it in a FastAPI endpoint that returns structured JSON, and connect it to your agent as a tool",
          "Write a one-page integration spec (source system, API, auth, fields, refresh frequency) as if for a client's IT team",
        ],
        resources: [
          r("SAP Business Accelerator Hub (free sandbox)", "https://api.sap.com/"),
          r("SAP API_EQUIPMENT reference", "https://api.sap.com/api/API_EQUIPMENT/overview"),
          r("OData basic tutorial (official)", "https://www.odata.org/getting-started/basic-tutorial/"),
          r("OAuth 2.0 (official)", "https://oauth.net/2/"),
          r("Stripe: idempotent requests", "https://docs.stripe.com/api/idempotent_requests"),
          r("MDN: Retry-After and HTTP 429", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After"),
        ],
      },
      {
        videos: [yt("Codebasics: Docker full course", "codebasics docker tutorial full course"), yt("TechWorld with Nana: Kubernetes crash course", "techworld with nana kubernetes crash course"), yt("freeCodeCamp: Terraform for beginners", "freecodecamp terraform course for beginners")],
        id: "devops", label: "Week 8", weeks: [8, 8], hours: 12,
        title: "DevOps for AI: Docker, Kubernetes, CI/CD",
        summary: "The FDE is responsible for deployment and continuous delivery, often on the client's own servers.",
        topics: [
          "Docker: multi-stage builds and small images for AI apps",
          "Container registries (Docker Hub, AWS ECR, Azure ACR)",
          "Kubernetes basics: deployments, services, config maps, secrets",
          "Resource limits and liveness and readiness probes",
          "GitHub Actions: lint, test, build, push, deploy",
          "API gateways: rate limiting, OAuth2 and JWT, CORS, routing",
          "Terraform basics for provisioning cloud resources",
          "Secrets managers (AWS Secrets Manager, Azure Key Vault)",
          "On-premise and air-gapped hosting: private registries, Ollama and vLLM",
        ],
        assignments: [
          "Containerise your multi-agent system and push the image to a registry",
          "Write a GitHub Actions workflow that runs tests and deploys on push to main",
          "Deploy to a cloud VM or container service and share the live URL",
        ],
        resources: [
          r("Docker: get started (official)", "https://docs.docker.com/learn/"),
          r("Docker: multi-stage builds (official)", "https://docs.docker.com/build/building/multi-stage/"),
          r("Kubernetes basics tutorial (official)", "https://kubernetes.io/docs/tutorials/kubernetes-basics/"),
          r("GitHub Actions docs (official)", "https://docs.github.com/en/actions"),
          r("Terraform tutorials (official)", "https://developer.hashicorp.com/terraform/tutorials"),
          r("Ollama (official repository)", "https://github.com/ollama/ollama"),
          r("vLLM docs (official)", "https://docs.vllm.ai/"),
        ],
      },
      {
        videos: [yt("LangSmith and Langfuse tracing", "langsmith langfuse LLM observability tracing tutorial"), yt("Codebasics: what is MLOps?", "codebasics what is MLOps")],
        id: "llmops", label: "Week 9", weeks: [9, 9], hours: 12,
        title: "LLMOps: observability, evaluation and security",
        summary: "Deploying is step one. LLMOps keeps the system observable, evaluated, secure and within budget once real users depend on it.",
        topics: [
          "Trace logging: inputs, outputs, latency and tokens per request (LangSmith, Langfuse, OpenTelemetry)",
          "Prometheus and Grafana metrics: requests per minute, P95 latency, error rate, token cost per day",
          "Evaluation in production: RAGAS, regression suites, hallucination rate against ground truth",
          "Cost management: token budgets, model routing, alert thresholds",
          "OWASP Top 10 for LLMs: prompt injection, data leakage, insecure output handling",
          "RBAC and SSO for multi-tenant AI apps (OAuth2, SAML, Azure AD)",
          "Scaling and reliability: autoscaling, Locust load tests, defining SLAs",
        ],
        assignments: [
          "Add LangSmith or Langfuse tracing to your agent and capture 50 test traces across work-order types",
          "Set up a Grafana dashboard: requests per minute, P95 latency, error rate, token cost per day",
          "Write a threat model: 3 prompt-injection risks with mitigations",
          "Load test your API with 50 concurrent users in Locust and document the results",
        ],
        resources: [
          r("OWASP Top 10 for LLM applications", "https://genai.owasp.org/llm-top-10/"),
          r("Langfuse docs (official)", "https://langfuse.com/docs"),
          r("LangSmith docs (official)", "https://docs.langchain.com/langsmith/observability"),
          r("RAGAS docs (official)", "https://docs.ragas.io/"),
          r("OpenTelemetry docs (official)", "https://opentelemetry.io/docs/"),
          r("Grafana: getting started (official)", "https://grafana.com/docs/grafana/latest/fundamentals/getting-started/"),
          r("Locust docs (official)", "https://docs.locust.io/"),
        ],
      },
      {
        videos: [yt("Gaurav Sen: system design playlist", "gaurav sen system design playlist"), yt("Codebasics: AI system design", "codebasics AI system design")],
        id: "system-design", label: "Week 10", weeks: [10, 10], hours: 12,
        title: "System design for enterprise AI: HLD and LLD",
        summary: "FDE interviews open with system design. HLD proves you can architect the system; LLD proves you can hand a precise spec to a developer or an AI coding agent.",
        topics: [
          "Why AI design differs: an LLM is non-deterministic, slow, costly and confidently wrong",
          "The model layer: API versus self-hosted, and routing small models first",
          "The retrieval layer: ingestion path versus query path; debug retrieval before blaming the model",
          "Orchestration and reliability maths: 95% per step over 10 steps is about 60% end to end",
          "The caching ladder: exact-response, then semantic, then a stable prompt prefix",
          "Graceful fallbacks: primary model, secondary, manual path, each announced to the user",
          "The trust layer: guardrails, evals as unit tests, end-to-end tracing",
          "High-Level Design: components, stack with trade-offs, deployment topology, NFRs",
          "Low-Level Design: OpenAPI specs, database schema, happy-path and failure sequence diagrams",
          "Architecture Decision Records: the decision, the alternatives rejected, what it costs",
        ],
        assignments: [
          "Write the HLD of a field-service SDD: architecture diagram, components, stack with trade-offs, topology, a model routing policy and one ADR",
          "Write the LLD: 8+ endpoints with models, schema (Equipment, WorkOrder, Technician, SLAPolicy), a creation sequence diagram and one for a failed ERP write",
          "Explain the design out loud in 5 minutes, record it, review it, and share the diagram on LinkedIn",
        ],
        resources: [
          r("OpenAPI specification (official)", "https://swagger.io/specification/"),
          r("Mermaid diagrams (official)", "https://mermaid.js.org/intro/"),
          r("draw.io (free)", "https://www.drawio.com/"),
          r("Architecture Decision Records", "https://adr.github.io/"),
          r("System design primer (free)", "https://github.com/donnemartin/system-design-primer"),
          r("Claude prompt caching (official)", "https://platform.claude.com/docs/en/build-with-claude/prompt-caching"),
        ],
      },
    ],
  },
  {
    id: "client-floor",
    title: "Section 2: Phase 2, product management and client-floor skills",
    when: "Weeks 11 to 16",
    blurb: "Phase 1 taught you to build. Phase 2 teaches you to work on the client floor: find the real problem, document it, manage the people and land the go-live.",
    modules: [
      {
        videos: [yt("The Mom Test: customer discovery interviews", "the mom test customer discovery interview techniques"), yt("5 Whys root cause analysis", "5 whys root cause analysis explained")],
        id: "discovery", label: "Week 11", weeks: [11, 11], hours: 8,
        title: "Problem discovery and user research",
        summary: "Be the calm doctor: a patient reports a headache, and you look for the cause before prescribing anything.",
        topics: [
          "The calm-doctor mindset: find the root cause before building",
          "5-Whys root cause analysis",
          "The Mom Test: open-ended questions people cannot lie to",
          "Shadowing end users and mapping their manual process step by step",
          "Separating the stated request from the real outcome: 'what does success look like?'",
          "Quantifying pain: manual hours, error rates, SLA breaches, cost per error",
          "Handling scope creep, NDAs and data-governance rules during discovery",
        ],
        assignments: [
          "Write a discovery interview script with 10 open-ended questions for a real process you know",
          "Run the interview and document the AS-IS steps, pain points and numbers",
          "Write a one-page problem statement with quantified impact, and have the interviewee confirm it",
        ],
        resources: [
          r("The Mom Test (book site)", "https://www.momtestbook.com/"),
          r("Five whys explained", "https://en.wikipedia.org/wiki/Five_whys"),
          r("Christensen Institute: jobs to be done", "https://www.christenseninstitute.org/theory/jobs-to-be-done/"),
        ],
      },
      {
        videos: [yt("BPMN basics with draw.io", "BPMN basics draw.io swimlane diagram tutorial"), yt("Swim-lane diagrams in Miro", "miro swimlane diagram tutorial")],
        id: "process-mapping", label: "Week 12", weeks: [12, 12], hours: 6,
        title: "AS-IS process mapping with swim-lane diagrams",
        summary: "Before automating anything, draw how the work happens today. The diagram is how you and the client agree on reality.",
        topics: [
          "BPMN basics: pools, swim-lanes, events, gateways, tasks",
          "Mapping the current manual workflow precisely",
          "Spotting automation candidates: repetitive, rule-based, high-volume, error-prone",
          "Designing the TO-BE diagram with stakeholders (Mermaid, draw.io or Miro)",
        ],
        assignments: [
          "Draw a complete AS-IS swim-lane diagram for the process you discovered",
          "Highlight the steps you would automate with AI and note why",
          "Share the diagram on LinkedIn with what you learned",
        ],
        resources: [
          r("Mermaid diagrams (official)", "https://mermaid.js.org/intro/"),
          r("draw.io (free)", "https://www.drawio.com/"),
          r("Camunda BPMN tutorial (free)", "https://camunda.com/bpmn/"),
          r("Miro (free tier)", "https://miro.com/"),
        ],
      },
      {
        videos: [yt("BRD and FRD explained", "BRD FRD explained business requirements document beginners"), yt("BRD template walkthrough", "business requirements document BRD template walkthrough")],
        id: "brd", label: "Week 13", weeks: [13, 13], hours: 6,
        title: "Business Requirement Document (BRD) mastery",
        summary: "An enterprise client judges your competence by your documentation before they see a line of code.",
        topics: [
          "BRD structure: executive summary, scope and out-of-scope, AS-IS and TO-BE, requirements, risks",
          "Measurable acceptance criteria: not 'fast' but 'assignment in 5 seconds or less at P95'",
          "Managing scope: what goes out and why",
          "Versioning and the change log",
          "Common mistakes: ambiguous requirements, missing exclusions, untestable criteria",
        ],
        assignments: [
          "Write a full BRD for your mapped process: 8+ sections and a table of 10+ functional requirements",
          "Get peer feedback: does every requirement have a measurable acceptance criterion?",
        ],
        resources: [
          r("Atlassian: product requirements guide", "https://www.atlassian.com/agile/product-management/requirements"),
          r("Diataxis: writing documentation people can follow", "https://diataxis.fr/"),
        ],
      },
      {
        videos: [yt("How to write a technical design document", "how to write a technical design document software"), yt("BRD, FRD and SRS formats compared", "BRD vs FRD vs SRS requirements specification explained")],
        id: "tdd", label: "Week 13", weeks: [13, 13], hours: 5,
        title: "Technical Design Document (TDD)",
        summary: "The BRD says what and why. The TDD tells a developer, or an AI coding agent, exactly how the system should behave.",
        topics: [
          "TDD versus BRD: deriving functional flows and data flows",
          "Field-level validation rules: mandatory fields, formats, tolerances",
          "Business-rule specs: SLA escalation at 80% warning and 100% auto-escalation",
          "Error scenarios and exception handling requirements",
          "Integration specs: source systems, APIs, auth, refresh frequency",
        ],
        assignments: [
          "Derive a TDD from your BRD: functional flows, validation rules, exception handling, integration specs",
          "Write one business-rule spec (flowchart and rule table), feed it to an AI coding agent, and check whether it builds correctly",
        ],
        resources: [
          r("Design docs at Google", "https://www.industrialempathy.com/posts/design-docs-at-google/"),
          r("OpenAPI specification (official)", "https://swagger.io/specification/"),
          r("Mermaid flowcharts (official)", "https://mermaid.js.org/syntax/flowchart.html"),
        ],
      },
      {
        videos: [yt("How to Avoid Death by PowerPoint", "how to avoid death by powerpoint david phillips tedx"), yt("Stakeholder mapping: influence and interest", "stakeholder mapping power interest grid explained")],
        id: "stakeholders", label: "Week 14", weeks: [14, 14], hours: 8,
        title: "Stakeholder management and communication",
        summary: "Technical skills get you shortlisted. These skills decide whether you succeed on the client floor.",
        topics: [
          "Mapping end users, process owners, IT gatekeepers and C-suite sponsors by influence and interest",
          "Saying no diplomatically: trading scope for timeline, and writing agreements down",
          "Communication rhythm: agendas, minutes, weekly status, escalation paths",
          "The 3-slide executive presentation: problem, solution, results",
          "Demoing outcomes, not architecture or code",
          "Communicating clearly across regional-language and English contexts",
          "Clarifying with authority: 'Help me understand: are you saying X or Y?'",
        ],
        assignments: [
          "Write a 300-word note: what problem does an FDE solve that a solutions engineer cannot?",
          "Record a 5-minute, 3-slide C-suite presentation of your Phase 1 project",
          "Run a mock stakeholder meeting with a difficult process owner, practise scope pushback, and capture minutes",
          "Write 3 LinkedIn posts on AI or FDE topics",
        ],
        resources: [
          r("Stakeholder analysis explained", "https://en.wikipedia.org/wiki/Stakeholder_analysis"),
          r("Toastmasters: find a club", "https://www.toastmasters.org/find-a-club"),
          r("Google SRE book: postmortem culture", "https://sre.google/sre-book/postmortem-culture/"),
        ],
      },
      {
        videos: [yt("UAT explained", "user acceptance testing UAT explained"), yt("Jira fundamentals", "jira tutorial for beginners atlassian")],
        id: "uat-golive", label: "Week 15", weeks: [15, 15], hours: 7,
        title: "UAT and go-live",
        summary: "UAT is where the client decides your system works. Go-live is where you prove it.",
        topics: [
          "UAT versus QA: what UAT validates that unit tests cannot",
          "Writing UAT scripts: scenario, pre-conditions, steps, expected versus actual, pass or fail",
          "Entry and exit criteria for UAT and for go-live",
          "Defect triage with real users: Critical, High, Medium, Low",
          "Go-live checklist and a documented rollback plan",
          "Hypercare: escalation matrix and incident response playbook",
        ],
        assignments: [
          "Write a 15-scenario UAT script covering P1 dispatch, SLA breach escalation, parts unavailability and skill mismatch",
          "Run UAT with a friend as the business user, track defects and fix the Priority 1s",
          "Write a go-live checklist with a rollback plan for your Phase 1 project",
        ],
        resources: [
          r("Acceptance testing explained", "https://en.wikipedia.org/wiki/Acceptance_testing"),
          r("Google SRE book: managing incidents", "https://sre.google/sre-book/managing-incidents/"),
          r("The Scrum Guide (official)", "https://scrumguides.org/scrum-guide.html"),
        ],
      },
      {
        videos: [yt("ADKAR change management model", "prosci ADKAR change management model explained"), yt("Kanban fundamentals", "kanban fundamentals explained")],
        id: "change-roi", label: "Week 15", weeks: [15, 15], hours: 7,
        title: "Change management, handover and proving ROI",
        summary: "The project is not done when the system works. It is done when the client's team uses it without you.",
        topics: [
          "Why end users resist AI systems, and the ADKAR model for addressing it",
          "End-user training: role-based guides, simple visual guides, short videos, FAQs",
          "KPI design: ROI, hours saved, error reduction, SLA compliance, MTTR",
          "KPI dashboards a non-technical client can read and trust",
          "IT handover pack: architecture overview, runbook, contact matrix, known issues",
          "Post-go-live review and feedback loops",
        ],
        assignments: [
          "Write a 3-page IT handover document: architecture overview, runbook, contact matrix, known issues",
          "Build a KPI dashboard: work orders processed, first-time fix rate, SLA compliance, technician utilisation, MTTR",
        ],
        resources: [
          r("Prosci ADKAR model (official)", "https://www.prosci.com/methodology/adkar"),
          r("Diataxis: writing documentation people can follow", "https://diataxis.fr/"),
          r("Grafana: getting started (official)", "https://grafana.com/docs/grafana/latest/fundamentals/getting-started/"),
        ],
      },
      {
        videos: [yt("Presenting a technical project to executives", "how to present a technical project to executives"), yt("Forward Deployed Engineer interviews", "forward deployed engineer FDE interview roadmap codebasics")],
        id: "capstone", label: "Week 16", weeks: [16, 16], hours: 8,
        title: "Capstone: present the whole project and get interview-ready",
        summary: "One week to turn sixteen weeks of work into something a hiring manager can see in ten minutes.",
        topics: [
          "Telling the project as a story: the problem, what you built, the measurable result",
          "A repository a stranger can run: README, diagram, demo link",
          "Answering 'what would you do differently?' with specifics",
        ],
        assignments: [
          "Record a 10-minute end-to-end presentation of the full project as if to a client CXO, and post it on LinkedIn",
          "Update your LinkedIn headline and profile for Forward Deployed AI Engineer roles",
          "Do one full mock interview in the Voice Mentor on system design and one on client discovery",
        ],
        resources: [
          r("Diataxis: writing documentation people can follow", "https://diataxis.fr/"),
          r("GitHub: about READMEs", "https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes"),
        ],
      },
    ],
  },
  {
    id: "sap-bonus",
    title: "Section 3: Bonus track, deep SAP integration and field service",
    when: "After week 16",
    blurb: "Not required for most FDE roles. If you target SAP-heavy consultancies or manufacturing and field-service clients, this depth sets you apart.",
    modules: [
      {
        videos: [yt("SAP OData introduction", "SAP OData introduction tutorial for beginners"), yt("SAP BAPI explained", "SAP BAPI tutorial explained RFC IDoc")],
        id: "sap-patterns", label: "Bonus", weeks: null, hours: 8,
        title: "SAP integration patterns",
        summary: "The ways data moves in and out of SAP, and how to document them for a client.",
        topics: [
          "Integration options: BAPI, OData, RFC and IDocs, and when each is used",
          "SAP CPI as middleware: integration flows, message mapping, content-based routing",
          "SAP Datasphere read views for AI: equipment performance, technician utilisation, SLA history",
          "BAPI integration catalogues: function, inputs, outputs, error codes (for example BAPI_ALM_ORDER_MAINTAIN)",
        ],
        assignments: ["Write a BAPI integration catalogue with 5 BAPIs: create work order, read equipment master, confirm operation, create service notification, check material availability"],
        resources: [
          r("SAP Business Accelerator Hub", "https://api.sap.com/"),
          r("SAP Integration Suite docs (official)", "https://help.sap.com/docs/integration-suite"),
          r("SAP Datasphere docs (official)", "https://help.sap.com/docs/SAP_DATASPHERE"),
          r("SAP Learning (free courses)", "https://learning.sap.com/"),
        ],
      },
      {
        videos: [yt("SAP PM overview and IW31 work orders", "SAP PM plant maintenance module overview IW31 work order"), yt("Field service SLAs and IoT predictive maintenance", "field service SLA IoT predictive maintenance explained")],
        id: "field-service", label: "Bonus", weeks: null, hours: 8,
        title: "Field service domain knowledge",
        summary: "The vocabulary of plant maintenance and field service, so you can follow the client's own people.",
        topics: [
          "Equipment master (IE01, IE03) and functional locations (IL01)",
          "Work orders (IW31, IW32, IW33) and notifications (IW51)",
          "Spare parts: reservations (MB21) and stock overview (MMBE)",
          "SLA management: response versus resolution time and the P1 to P4 priority matrix",
          "Technician scheduling: skill-based and geography-based routing",
          "IoT predictive maintenance: how sensor data triggers a work order",
        ],
        assignments: ["Sketch the flow from a vibration alert to a closed work order, naming the SAP object touched at each step"],
        resources: [
          r("SAP Learning (free courses)", "https://learning.sap.com/"),
          r("SAP Community", "https://community.sap.com/"),
          r("SAP API_EQUIPMENT reference", "https://api.sap.com/api/API_EQUIPMENT/overview"),
        ],
      },
    ],
  },
];

export const CURRICULUM = withNotes(FDE_SECTIONS);

export type Principle = { n: number; title: string; short: string; detail: string };

/** Section 4: the 12 principles of a great Forward Deployed Engineer. */
export const PRINCIPLES: Principle[] = [
  { n: 1, title: "Communication", short: "Listen in the client's natural language and clarify the requirement.", detail: "Good communication is not fluent English. If the client's team speaks Hindi or another regional language, follow what they are actually saying, or you will miss the real requirement." },
  { n: 2, title: "Adaptability", short: "Adjust to the client's stack, culture and changing scope.", detail: "Every client has a different culture, tech stack, hierarchy and pace. Adapt to the environment, the tools available and each stakeholder's style without losing momentum." },
  { n: 3, title: "AI-Native Work Style", short: "Use Claude, Cursor and Eraser.io to move faster without giving up quality.", detail: "The bar is not 'did you use AI'. It is 'did you deliver quality output on time'. Use AI tools to accelerate, and stay responsible for the result." },
  { n: 4, title: "Confidence Under Uncertainty", short: "Ask 'Help me understand: are you saying X or Y?' with authority.", detail: "When you do not understand something in requirements gathering, ask a clarifying question with authority instead of showing doubt, and read up on the unfamiliar concept before the next meeting." },
  { n: 5, title: "Speed", short: "A working prototype in 48 hours beats polished slides.", detail: "Enterprise timelines are unforgiving: board deadlines, audit cycles, seasonal cut-offs. Going from a workshop to a rough working demo fast is what clients remember." },
  { n: 6, title: "Cost-Efficient AI", short: "Lightweight models for extraction, frontier models only when accuracy demands it.", detail: "Choose models bottom-up: a small, cheap model for classification and extraction, a premium model only where synthesis needs it. Cost efficiency is a competitive advantage." },
  { n: 7, title: "Build Agentic, Not Hardcoded", short: "Client-configurable rules and prompts.", detail: "Clients send change requests constantly. Build so the client's own team can update business logic through instructions, configurable rules or no-code screens, without a developer." },
  { n: 8, title: "Always Include a Memory Layer", short: "The system learns from feedback without constant developer intervention.", detail: "Once the build team moves on, they cannot be on call forever. Give the agent a memory layer so it learns from corrections and user feedback over time." },
  { n: 9, title: "Know On-Premise Deployment", short: "Docker, Kubernetes and Ollama for data-sensitive enterprises.", detail: "'How does this deploy on our servers?' is asked at almost every enterprise. Know on-premise Kubernetes, air-gapped registries and private LLM hosting, because many regulated clients cannot use public cloud." },
  { n: 10, title: "AI Governance Awareness", short: "DPDP Act, GDPR, audit trails, bias and explainability.", detail: "Governance is becoming a compliance requirement. Know the basics of data privacy law, model explainability, audit trails and bias monitoring so you can talk to legal and compliance teams." },
  { n: 11, title: "Know the ERP Landscape", short: "Systems of record, master versus transactional data, connectors.", detail: "You will almost always build on an ERP. You do not need consultant depth, but you must know what the system of record is, which module owns which data, and how data gets out." },
  { n: 12, title: "User Training for a Broad Audience", short: "Train non-technical staff with simple visual guides.", detail: "End users are often HR managers, procurement officers and finance executives. Showing them what the AI does, where to step in and who to call matters as much as building it." },
];

export type MasteryTrack = {
  /** The value of ?track= in the URL; "" is the default track. */
  id: string;
  label: string;
  title: string;
  blurb: string;
  sections: CurriculumSection[];
  /** Only the FDE track follows the numbered 16-week plan and has the 12 principles. */
  planned: boolean;
};

/** The switchable mastery tracks. Module ids are unique across all of them. */
export const MASTERY_TRACKS: [MasteryTrack, ...MasteryTrack[]] = [
  { id: "", label: "Forward Deployed AI Engineer", title: "Master Forward Deployed AI Engineer curriculum", blurb: `From the foundations to the client floor in ${PLAN_WEEKS} weeks.`, sections: CURRICULUM, planned: true },
  { id: "email", label: "Email Infrastructure & KumoMTA", title: "Email infrastructure, deliverability and KumoMTA engineering", blurb: "From the SMTP conversation to a high-volume sender that inbox providers trust.", sections: withNotes(EMAIL_SECTIONS), planned: false },
  { id: "seo", label: "Technical SEO & AI Search", title: "Technical SEO, search data pipelines and AI search (GEO)", blurb: "Crawling and audits, speed, structured data, your own search data pipelines, and visibility in AI answers.", sections: withNotes(SEO_SECTIONS), planned: false },
];
export const trackOf = (id: string | undefined | null) => MASTERY_TRACKS.find((t) => t.id === id) ?? MASTERY_TRACKS[0];

export const ALL_MODULES = MASTERY_TRACKS.flatMap((t) => t.sections).flatMap((s) => s.modules);

export type CurriculumItem = { id: string; kind: "topic" | "assignment"; text: string };

/** The tickable items of one module: topics first, then assignments. */
export const itemsOf = (m: CurriculumModule): CurriculumItem[] => [
  ...m.topics.map((text, i) => ({ id: `${m.id}:t${i + 1}`, kind: "topic" as const, text })),
  ...m.assignments.map((text, i) => ({ id: `${m.id}:a${i + 1}`, kind: "assignment" as const, text })),
];

export const ITEM_IDS: ReadonlySet<string> = new Set(ALL_MODULES.flatMap((m) => itemsOf(m).map((i) => i.id)));
export const MODULE_IDS = ALL_MODULES.map((m) => m.id) as [string, ...string[]];

export const PACES = {
  WORKDAY: { label: "Working Day", perDay: "1 hr/day", studyMinutes: 60, blocks: [{ label: "Study or build", minutes: 60, href: null }] },
  FULL_TIME: {
    label: "Full-Time Focus", perDay: "4 hrs/day", studyMinutes: 150,
    blocks: [
      { label: "Voice mentor", minutes: 30, href: "/growth" },
      { label: "Study and build", minutes: 150, href: null },
      { label: "Job outreach", minutes: 60, href: "/opportunities" },
    ],
  },
} as const;
export type PaceKey = keyof typeof PACES;
export const PACE_KEYS = Object.keys(PACES) as [PaceKey, ...PaceKey[]];
/** One rest day a week. */
export const STUDY_DAYS_PER_WEEK = 6;

/** Whole weeks needed for this many hours of study at a pace. */
export const weeksFor = (hours: number, pace: PaceKey) => Math.ceil((hours * 60) / (PACES[pace].studyMinutes * STUDY_DAYS_PER_WEEK));
/** Study days needed for this many hours at a pace. */
export const daysFor = (hours: number, pace: PaceKey) => Math.max(1, Math.ceil((hours * 60) / PACES[pace].studyMinutes));

/** Hours of a module still ahead, in proportion to its unticked items. */
export function hoursLeft(m: CurriculumModule, done: ReadonlySet<string>) {
  const items = itemsOf(m);
  return (m.hours * items.filter((i) => !done.has(i.id)).length) / items.length;
}

/** Which week of the plan a day falls in: 1 on the start day, and it keeps counting past the last week. */
export function planWeek(startDay: string, today: string) {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${startDay}T00:00:00Z`)) / 86_400_000);
  return Math.max(1, Math.floor(days / 7) + 1);
}

/** `detail` is the track's name for a module, and the long explanation for a principle. */
export type QuizFocus = {
  id: string; kind: "module" | "principle" | "project"; label: string; topics: string[]; detail: string;
  /** For a project: the facts behind each topic, in the same order, so answers are checked against the real system. */
  facts?: string[];
  /** For a project: a model answer for each topic, in the same order. */
  answers?: string[];
};

/** What the Voice Mentor quizzes on for "Quiz me on this module" and "Practice this principle". */
export function quizFocus(id: string | undefined | null): QuizFocus | null {
  if (!id) return null;
  const m = ALL_MODULES.find((x) => x.id === id);
  if (m) return { id: m.id, kind: "module", label: m.title, topics: m.topics, detail: MASTERY_TRACKS.find((t) => t.sections.some((s) => s.modules.includes(m)))!.label };
  const p = PRINCIPLES.find((x) => `principle-${x.n}` === id);
  return p ? { id, kind: "principle", label: `Principle ${p.n}: ${p.title}`, topics: [p.short], detail: p.detail } : null;
}
