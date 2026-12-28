import type { ProjectWalkthrough } from "@/modules/portfolio/projectModules";

/** Written from this project's code, README and architecture notes on 28 Dec 2026. Edit the text here when the code changes. */
export const SEO_PLATFORM: ProjectWalkthrough = {
  "key": "seo-platform",
  "name": "SEO Automation Platform",
  "oneLine": "A web app for SEO agencies and site owners that checks a website, finds problems, drafts the fixes, and only publishes a fix after a person approves it.",
  "stack": [
    "Node 22 + TypeScript",
    "Express (REST API)",
    "TypeORM",
    "PostgreSQL (own SEO database and schema, about 93 seo_* tables)",
    "pgvector (optional, for page similarity)",
    "Screaming Frog SEO Spider CLI (the crawl engine)",
    "Playwright / Chromium (rendering and PDF)",
    "React 18 + Vite + Ant Design",
    "TanStack Router and Query, Redux Toolkit",
    "Vitest",
    "Google Search Console, GA4, PageSpeed, Business Profile, Drive, Ads, Merchant APIs",
    "Shopify, WordPress, Webflow, Cloudflare Workers + KV",
    "DataForSEO, Semrush, Ahrefs",
    "The organization's own LLM (OpenAI, Gemini, Perplexity and others)"
  ],
  "flow": {
    "title": "A person starts a website check, the audit finds an issue, a person approves the fix, and it is published and re-checked",
    "steps": [
      {
        "title": "Someone clicks Run crawl (or the schedule fires)",
        "detail": "The React screen calls POST /api/{appId}/{orgId}/seo/projects/:id/crawls (frontend hook useRunCrawl.ts). The same path is started every 5 minutes by the job seo-scheduled-crawls for websites whose next_crawl_at has passed."
      },
      {
        "title": "The request is checked",
        "detail": "seo.routes.ts runs sign-in, organization and the intelligence_seo permission checks. Then seoCrawl.service.ts refuses the crawl (409) if nobody recorded permission to crawl the site (crawlAuthorizedAt) or if a crawl is already running, and saves a seo_crawls row with status queued."
      },
      {
        "title": "An in-process queue picks it up",
        "detail": "The crawl goes into CrawlQueue inside the API process, which runs at most 2 crawls at once. The worker starts the Screaming Frog SEO Spider command-line program (crawler/screamingFrog.ts, sfProcess.ts)."
      },
      {
        "title": "The live website is read",
        "detail": "Screaming Frog fetches the site's pages and writes internal_all.csv and all_inlinks.csv. crawler/siteFiles.ts also reads robots.txt and the sitemaps through an SSRF-safe fetcher (one that refuses private network addresses)."
      },
      {
        "title": "Pages, links and issues are saved",
        "detail": "The export is imported into seo_pages and seo_links. seoAudit.service.ts then runs the audit rules in batches and, in one transaction, writes seo_audit_runs and seo_issues, updates seo_issue_states, and rebuilds seo_findings. After that the event crawl.finished is emitted."
      },
      {
        "title": "The person sees issues, approves a fix, and it goes live",
        "detail": "The Issues and Action Center screens show the findings. A fix (for example a new page title) becomes a change-set in seo_change_sets; it moves draft -> in_review -> approved, and only then a publisher writes it to Shopify, WordPress (as a draft), Cloudflare edge rules, or marks it apply-by-hand. The next crawl marks the issue fixed or reopens it."
      }
    ]
  },
  "groups": [
    {
      "title": "Crawling and auditing",
      "modules": [
        {
          "id": "seo-crawler",
          "name": "Crawler (Screaming Frog import)",
          "path": "backend/src/seo/crawler",
          "whatItDoes": "Runs the website crawl and turns the result into rows the app can use. Screaming Frog SEO Spider is the only crawl engine; this folder starts it and reads its export files.",
          "whyWeBuiltIt": "Every other feature needs a list of the site's pages and links. Without it there is nothing to audit, plan or fix.",
          "howItWorks": "screamingFrog.ts starts the Screaming Frog command-line program, sfProcess.ts can stop its whole process tree, and the CSV exports are streamed into seo_pages and seo_links with a file-size limit. siteFiles.ts reads robots.txt and sitemaps, platformDetect.ts guesses Shopify, WordPress, Webflow or Next.js, and httpFetcher.ts blocks private network addresses. The old built-in crawler.ts only runs inside tests.",
          "interviewLine": "I wrapped the Screaming Frog command-line crawler so my app starts it, stops it safely, and imports its CSV exports into Postgres with size limits."
        },
        {
          "id": "seo-render",
          "name": "JavaScript rendering",
          "path": "backend/src/seo/render",
          "whatItDoes": "Opens a page in a headless Chromium browser to see content that only appears after JavaScript runs. It also turns report HTML into PDF.",
          "whyWeBuiltIt": "Many modern sites show an empty page in raw HTML. Without rendering, the audit would wrongly report missing titles and text.",
          "howItWorks": "renderer.ts uses Playwright; every request the browser makes is intercepted and fetched through the SSRF-safe fetcher, GET only, with limits per page. renderCheck.service.ts compares raw HTML with the rendered page for the home page and up to 9 pages, and if content needs JavaScript it switches the project to rendered mode and raises a JS_RENDERING_REQUIRED finding.",
          "interviewLine": "I added a Playwright renderer where the browser never touches the network directly, so even rendering a customer page cannot reach our private network."
        },
        {
          "id": "seo-audit",
          "name": "Audit rules engine",
          "path": "backend/src/seo/audit",
          "whatItDoes": "Runs a fixed set of technical and on-page rules over a finished crawl and reports issues per page. It also compares one crawl with another.",
          "whyWeBuiltIt": "A crawl is just raw data. The rules turn it into a clear list of what is wrong and how to fix it.",
          "howItWorks": "rules.ts holds the rules and thresholds, each with a version. batchedAudit.ts reads the stored crawl in batches so memory stays bounded, stateSync.ts decides which issues are now fixed or have come back, and fixGuides.ts gives step-by-step fixes. The code is pure (no database); seoAudit.service.ts saves seo_audit_runs, seo_issues and seo_issue_states.",
          "interviewLine": "I built the audit as pure, versioned rules that run in batches, with a fingerprint per issue so status survives every re-crawl."
        },
        {
          "id": "seo-checks",
          "name": "PageSpeed and index checks",
          "path": "backend/src/seo/checks",
          "whatItDoes": "Runs two free checks: page speed for one page of each template, and whether Google has indexed the important pages.",
          "whyWeBuiltIt": "A crawl cannot tell you Core Web Vitals or what Google actually indexed. These checks fill that gap without paid tools.",
          "howItWorks": "pagespeed.ts calls the Google PageSpeed Insights API v5 and keeps only normalised lab and field numbers. seoChecks.service.ts calls Search Console URL Inspection inside a daily budget. Runs go to seo_check_runs, results to seo_check_results, and problems become findings.",
          "interviewLine": "I call PageSpeed Insights and Search Console URL Inspection on a budget and store only normalised results with their source and fetch time."
        },
        {
          "id": "seo-imports",
          "name": "Historical imports",
          "path": "backend/src/seo/imports",
          "whatItDoes": "Lets a person upload old CSV or Excel exports (Screaming Frog, SE Ranking, Search Console) and compare that history with the live crawl.",
          "whyWeBuiltIt": "New clients arrive with years of data in spreadsheets. Without imports that history is lost and nothing can be compared.",
          "howItWorks": "Upload gives a preview first; rows are stored but ignored until a person confirms. importParser.ts checks file type, size (15 MB, 100,000 rows), URLs, redirects and duplicates, and csvAsync.ts parses in pieces so the server stays responsive. Data lives in seo_imports and seo_import_records and is always labelled as imported history.",
          "interviewLine": "I built a preview-then-confirm import so a bad spreadsheet never silently becomes live data."
        },
        {
          "id": "seo-workflow",
          "name": "Action Center and tasks",
          "path": "backend/src/seo/workflow",
          "whatItDoes": "Groups issues into findings and lets people turn findings into numbered tasks (SEO-1, SEO-2...).",
          "whyWeBuiltIt": "Thousands of per-page issues are not workable. A team needs a short list of problems and tasks with owners.",
          "howItWorks": "syncFindings rebuilds seo_findings inside the audit transaction, one finding per audit rule. A finding resolves only when a crawl verifies the fix, and reopens as regressed if it returns. Tasks live in seo_tasks, and signalFindings.ts adds findings from PageSpeed, indexing, keyword and rendering checks.",
          "interviewLine": "I made findings close only when a new crawl proves the fix, so nobody can mark a problem solved by hand."
        },
        {
          "id": "seo-intelligence",
          "name": "Update Center and rule settings",
          "path": "backend/src/seo/intelligence",
          "whatItDoes": "Reads official news feeds (Google Search Central, Bing, schema.org, Shopify, WordPress and more) and shows what changed. It also lets an organization tune audit rules safely.",
          "whyWeBuiltIt": "SEO rules change when search engines change. Teams need to know, and need a controlled way to adjust thresholds.",
          "howItWorks": "The job seo-intelligence-poll reads feeds listed in sources.ts, feedParser.ts parses RSS/Atom/JSON, and classify.ts labels items by fixed rules; items go to seo_intel_updates. Rule changes follow propose -> test on the latest crawls -> approve, stored as versions in seo_rule_versions with rollback.",
          "interviewLine": "I built a feed reader for official search updates plus versioned rule settings that must be tested and approved before they change any audit."
        }
      ]
    },
    {
      "title": "Search data and integrations",
      "modules": [
        {
          "id": "seo-google",
          "name": "Google Search Console and GA4",
          "path": "backend/src/seo/google",
          "whatItDoes": "Connects a Google account and copies search and analytics numbers into our database. It only reads from Google.",
          "whyWeBuiltIt": "Clicks, impressions and visits are the proof that SEO work matters. Almost every later module reads this data.",
          "howItWorks": "seoGoogleOAuth.service.ts runs OAuth with PKCE, single-use state and encrypted refresh tokens (seo_google_connections, seo_oauth_states). googleHttp.ts retries on 429/5xx and refreshes tokens on 401. seoGoogleData.service.ts syncs up to 93 days into seo_gsc_rows and seo_ga4_rows and records each run in seo_sync_runs.",
          "interviewLine": "I built a read-only Google OAuth integration with PKCE and encrypted tokens that syncs Search Console and GA4 rows into Postgres with retries."
        },
        {
          "id": "seo-health",
          "name": "Integration health",
          "path": "backend/src/seo/health",
          "whatItDoes": "Tells you, for each integration of a website, whether it really works: connected, right property, and data arriving.",
          "whyWeBuiltIt": "A saved connection can point at the wrong website or stop syncing. Reports built on that would be wrong without anyone noticing.",
          "howItWorks": "propertyMatch.ts compares Search Console properties and GA4 streams with the address the site is really served from. healthRules.ts gives a status such as working, no data or wrong property. seoIntegrationHealth.service.ts reads saved records, and verifyLive does read-only Google calls and stores the result on seo_projects and seo_data_sources.",
          "interviewLine": "I never show a connection as working just because it was saved; it needs a fresh sync, stored rows and a property that matches the site."
        },
        {
          "id": "seo-connections",
          "name": "Token connections (Webflow, Bing, social)",
          "path": "backend/src/seo/connections",
          "whatItDoes": "Stores a website's access tokens for Webflow, Bing Webmaster Tools, a Facebook page, Instagram and LinkedIn, and holds the small clients that use them.",
          "whyWeBuiltIt": "Each outside service needs a login. Keeping them in one place means one safe way to save, check and remove them.",
          "howItWorks": "A token is saved in seo_provider_connections only after the service accepts it, encrypted, and never returned. providerHttp.ts only calls a fixed list of hosts. bingClient.ts reads search figures, webflowPublisher.ts writes approved titles and descriptions, and socialDirect.ts posts approved posts. The direct posting was tested with stand-in answers only, not a real account.",
          "interviewLine": "I keep every third-party token encrypted in one table and only save it after the provider has accepted it."
        },
        {
          "id": "seo-providers",
          "name": "Paid data provider rules",
          "path": "backend/src/seo/providers",
          "whatItDoes": "Shared rules for calling paid SEO data services: DataForSEO, Semrush and Ahrefs.",
          "whyWeBuiltIt": "These services bill per call. Without shared rules one request could be retried or sent to two providers and billed twice.",
          "howItWorks": "providerCall.ts gives retries with back-off only for errors that are safe to repeat, and reports usage of every call. providerChoice.ts picks the provider and only tries the next one when the first returned no data or refused. dataForSeo.ts and ahrefs.ts are the clients.",
          "interviewLine": "I wrote the provider fallback so a timeout never triggers a second paid call for the same answer."
        },
        {
          "id": "seo-keywords",
          "name": "Keywords",
          "path": "backend/src/seo/keywords",
          "whatItDoes": "Builds the keyword list of a website from Search Console data, tracks positions, and finds easy wins.",
          "whyWeBuiltIt": "Keywords tell you what people search for. Without this the team would guess which pages to improve.",
          "howItWorks": "keywordRules.ts classifies intent and finds opportunities such as positions 4 to 20 or low click rate. seoKeywordStore.service.ts keeps seo_keywords, seo_keyword_pages and seo_rank_snapshots and spots two pages competing for one keyword. Positions are Search Console averages, not paid rank tracking.",
          "interviewLine": "I built the keyword store on Search Console data only, so there is no paid rank tracker to maintain."
        },
        {
          "id": "seo-research",
          "name": "Keyword research and SERP analysis",
          "path": "backend/src/seo/research",
          "whatItDoes": "Finds new keywords from seed words, compares keywords with competitors, and scores a page against the top Google results.",
          "whyWeBuiltIt": "A new project has little Search Console data. Research gives a starting keyword plan.",
          "howItWorks": "seoResearch.service.ts expands seeds with Google autocomplete, DataForSEO, Semrush or Ahrefs and imported sheets, then cleans, groups and scores them. Results go to seo_research_lists and seo_research_keywords, and search result pages are cached 14 days in seo_serp_snapshots. Paid calls happen only when a person asks, and the cost is recorded.",
          "interviewLine": "I built the keyword research flow with provider fallback and a 14-day cache so paid lookups are not repeated."
        },
        {
          "id": "seo-authority",
          "name": "Backlinks (authority)",
          "path": "backend/src/seo/authority",
          "whatItDoes": "Keeps the history of links from other sites to the client and to competitors, and suggests link gaps and lost links.",
          "whyWeBuiltIt": "Links from other sites are a main ranking signal. Teams need to see when links are lost and where competitors get theirs.",
          "howItWorks": "Data comes from DataForSEO, Semrush or Ahrefs with the organization's own key, or from an uploaded export. seoAuthority.service.ts stores first seen, last seen and lost in seo_backlinks. authorityRules.ts creates backlink_gap and lost_backlink opportunities; the weekly paid refresh is opt-in.",
          "interviewLine": "I store backlink history so the app can tell when a link was first seen and when it was lost."
        },
        {
          "id": "seo-competitors",
          "name": "Competitor discovery",
          "path": "backend/src/seo/competitors",
          "whatItDoes": "Keeps the list of a website's competitors, added by hand or suggested automatically.",
          "whyWeBuiltIt": "Keyword gap, AI visibility and content features all need to know who the competitors are.",
          "howItWorks": "seoCompetitorDiscovery.service.ts suggests domains that overlap with the site's own Search Console searches, using saved search results, DataForSEO or an AI engine. Rows live in seo_competitors, at most 10 active. Automatic runs only read saved results unless the website opted in to paid weekly discovery.",
          "interviewLine": "I made competitor discovery read saved data by default and spend money only when a person opts in."
        },
        {
          "id": "seo-paid",
          "name": "Paid ads reporting and ad drafts",
          "path": "backend/src/seo/paid",
          "whatItDoes": "Shows Google Ads and Meta Ads numbers next to free search, and prepares paused ad campaign drafts as a file to import.",
          "whyWeBuiltIt": "Clients want one view of paid and free search. But an app that could spend ad money by mistake would be dangerous.",
          "howItWorks": "adsClients.ts calls reporting endpoints only and seoPaid.service.ts syncs into seo_ads_rows. seoAdDrafts.service.ts generates drafts in seo_ad_drafts; a person must approve and re-type the daily budget, and the export is a Google Ads Editor CSV or Meta sheet with status Paused. Pushing a campaign through the API is not built on purpose.",
          "interviewLine": "I designed the ads module so the platform can never spend money: drafts leave only as a paused import file after a person re-types the budget."
        }
      ]
    },
    {
      "title": "Planning and opportunities",
      "modules": [
        {
          "id": "seo-opportunities",
          "name": "Opportunity store",
          "path": "backend/src/seo/opportunities",
          "whatItDoes": "One shared place where every engine saves its suggestions. A suggestion becomes a task only when a person accepts it.",
          "whyWeBuiltIt": "Without one store each engine would create its own lists, and re-runs would overwrite a person's decisions.",
          "howItWorks": "opportunityStore.service.ts syncs drafts into seo_opportunities by engine and type: new ones are inserted, known ones refreshed, and ones no longer detected expire. Accepted and dismissed rows keep their status. Accept creates a seo_tasks row, and for content types also a seo_content_items row.",
          "interviewLine": "I built one opportunity store so every engine can re-run safely without undoing what a person accepted or dismissed."
        },
        {
          "id": "seo-engines",
          "name": "Rule engines runner",
          "path": "backend/src/seo/engines",
          "whatItDoes": "Runs the rule engines that need no outside call: content, internal links, AEO, GEO, local and conversion.",
          "whyWeBuiltIt": "Suggestions must stay fresh as data changes. One runner keeps all engines consistent and scheduled.",
          "howItWorks": "seoEngines.service.ts loads crawl, Search Console, keyword and client data once (engineData.ts), calls each engine's pure rules, and hands the results to the opportunity store. The job seo-engines-daily runs it per project.",
          "interviewLine": "I keep the suggestion engines as pure functions and run them daily through one service that owns the data loading."
        },
        {
          "id": "seo-discovery",
          "name": "Business discovery",
          "path": "backend/src/seo/discovery",
          "whatItDoes": "Guesses the kind of business, its goal, conversion points and locations from the crawled pages.",
          "whyWeBuiltIt": "The right SEO plan depends on the business type. This saves a long onboarding form.",
          "howItWorks": "seoDiscovery.service.ts reads up to 500 pages of the latest crawl and applies discoveryRules.ts. If the organization connected an AI model it can refine the guess. The result is saved in seo_discovery_profiles and nothing is applied to the client until a person confirms it.",
          "interviewLine": "I built discovery to suggest the business profile from the crawl, but a person always confirms it before it is used."
        },
        {
          "id": "seo-strategy",
          "name": "Strategy templates and client plans",
          "path": "backend/src/seo/strategy",
          "whatItDoes": "Turns versioned plan templates (generic, ecommerce, local, SaaS) into a plan for one client.",
          "whyWeBuiltIt": "Agencies repeat the same playbook. Templates make plans fast, but a template edit must not change a plan already agreed.",
          "howItWorks": "Generating a plan copies matching steps from seo_playbook_templates into seo_strategy_items under a seo_strategies row. A person edits and approves; only then items due in the next 30 days become tasks, and the plan-tick job adds later ones.",
          "interviewLine": "I copy template steps into each client's plan so a later template change never alters an approved plan."
        },
        {
          "id": "seo-program",
          "name": "SEO Program workbook",
          "path": "backend/src/seo/program",
          "whatItDoes": "One workspace for a 3 to 12 month engagement: basic audit, setup checklist, weekly worksheet, keyword map, page plan, blog plan and KPIs. It downloads as Word and Excel.",
          "whyWeBuiltIt": "Agencies run engagements from spreadsheets. This keeps the same sheet but fills it from real data.",
          "howItWorks": "planBuilder.ts, pagePlan.ts, blogPlan.ts and sprintPlan.ts are pure builders; seoProgram.service.ts saves seo_programs and seo_workbook_rows and never overwrites a row a person edited. export/ writes .docx and .xlsx without extra libraries. Optional Google Drive sync uses the drive.file scope, and a weekly job can submit sitemaps to Search Console with a separate opt-in grant.",
          "interviewLine": "I generate the whole engagement workbook from live data, and regeneration leaves any row a person edited alone."
        },
        {
          "id": "seo-generation",
          "name": "Generate complete SEO project",
          "path": "backend/src/seo/generation",
          "whatItDoes": "One button that runs the existing modules in order: health check, crawl, audit, findings, recommendations, approval items, plan, tasks, work sheets and documents.",
          "whyWeBuiltIt": "Setting up a new client by hand takes many steps. This chains them and can resume if the server stops.",
          "howItWorks": "seoGeneration.service.ts stores each run and its step states in seo_generation_runs; one server claims a run with a heartbeat, and the job seo-generation-runner continues waiting runs. Documents are stored in seo_documents. clientApproval.service.ts makes signed links (seo_approval_links, seo_client_decisions) so a client can approve without logging in. End-to-end runs on real client websites were not done yet.",
          "interviewLine": "I built a resumable multi-step run that chains crawl, audit, plan and documents, where each step can safely run again."
        },
        {
          "id": "seo-workplan",
          "name": "Weekly work plan",
          "path": "backend/src/seo/workplan",
          "whatItDoes": "Builds a Monday-to-Friday plan from live data: technical, keywords and on-page, content, links, then reporting.",
          "whyWeBuiltIt": "A person opening the app should see what to do this week without digging through every screen.",
          "howItWorks": "seoWorkPlan.service.ts reads open findings, opportunities and settings for the project's time zone and applies workPlanRules.ts. It is read-only, except 'add to tasks', which creates seo_tasks rows due on their day.",
          "interviewLine": "I turn the project's live data into a simple weekly plan, and only an explicit click creates tasks."
        }
      ]
    },
    {
      "title": "Content and AI writing",
      "modules": [
        {
          "id": "seo-ai",
          "name": "AI text gateway",
          "path": "backend/src/seo/ai",
          "whatItDoes": "The single way SEO features ask a language model for text, plus checks on what the model wrote.",
          "whyWeBuiltIt": "If each feature called the model its own way, cost limits and safety checks would be missed somewhere.",
          "howItWorks": "seoAi.ts uses the organization's first active LLM connection, caps output tokens per kind of call, and returns null when there is no model so callers say so instead of inventing text. draftChecks.ts flags links, emails, phone numbers, prices or figures that were not in the source text as reviewer warnings.",
          "interviewLine": "I route every model call through one function with token caps, and I flag any number or link the model added that was not in the source."
        },
        {
          "id": "seo-brand",
          "name": "Brand Brain",
          "path": "backend/src/seo/brand",
          "whatItDoes": "One record of confirmed facts per website: name, tone, products, proof points, FAQs and forbidden words. AI text is written using these facts.",
          "whyWeBuiltIt": "Without grounding, a model invents facts about the business. That is a real risk when text goes on a client's site.",
          "howItWorks": "The record is in seo_brand_knowledge and only a person saves it. grounding.ts adds the facts to the prompt and re-asks once if a forbidden term appears. brandExtract.ts can propose a draft from crawled titles and headings, keeping a claim only if it is literally on the page.",
          "interviewLine": "I ground every customer-facing AI draft in a human-confirmed brand record and check it against a forbidden-terms list."
        },
        {
          "id": "seo-content",
          "name": "Content pipeline",
          "path": "backend/src/seo/content",
          "whatItDoes": "Manages content from idea to brief to draft to review, plus refresh drafts for pages losing visitors and city/service pages.",
          "whyWeBuiltIt": "Content is most of ongoing SEO work. It needs a pipeline with review, not loose documents.",
          "howItWorks": "seoContent.service.ts keeps seo_content_items with brief and draft; drafts come from a template or the AI model and pass an HTML allow-list (sanitize.ts). Submitting creates a content change-set that a person applies by hand after approval. competitors.service.ts samples competitor pages politely (robots.txt, 1 request a second).",
          "interviewLine": "I built the content pipeline so a draft can only reach a website through an approved change-set."
        },
        {
          "id": "seo-drafts",
          "name": "Title, description and alt-text drafts",
          "path": "backend/src/seo/drafts",
          "whatItDoes": "Writes draft page titles, meta descriptions and image alt text in bulk.",
          "whyWeBuiltIt": "Missing titles and alt text are the most common audit issues. Fixing hundreds by hand is slow.",
          "howItWorks": "metadataDrafts.service.ts builds drafts from the page's own H1/title (template) or the AI model with the page's Search Console keyword. imageAltDrafts.service.ts uses the file name and page context, and skips images with nothing to go on. Output is always a change-set in draft status for website or Shopify.",
          "interviewLine": "I generate metadata drafts in bulk but they always land as draft change-sets waiting for a person."
        },
        {
          "id": "seo-embeddings",
          "name": "Semantic internal links",
          "path": "backend/src/seo/embeddings",
          "whatItDoes": "Turns each page into a vector (a list of numbers that captures meaning) and suggests internal links between pages that are close in meaning.",
          "whyWeBuiltIt": "Rule-based linking misses related pages that use different words. Meaning-based matching finds them.",
          "howItWorks": "pageText.ts builds text from title, H1, description and headings. embedder.ts uses the organization's OpenAI or Gemini embedding model, or an optional local model. Vectors are stored in seo_page_embeddings; neighbours come from pgvector when installed, otherwise from a comparison in Node. similarity.ts creates semantic_link opportunities.",
          "interviewLine": "I added embedding-based link suggestions that use pgvector when it is available and fall back to in-memory comparison when it is not."
        },
        {
          "id": "seo-links",
          "name": "Internal linking",
          "path": "backend/src/seo/links",
          "whatItDoes": "Finds orphan pages (no links in), weak pages and link suggestions, and shows a topic cluster graph.",
          "whyWeBuiltIt": "Pages with no internal links are hard for Google and visitors to find.",
          "howItWorks": "linkRules.ts is a pure rule engine over the crawl's seo_links and seo_pages. seoLinks.service.ts returns stats, open opportunities by type from seo_opportunities, and the graph data.",
          "interviewLine": "I built the internal-link engine as pure rules over the crawl's link table."
        },
        {
          "id": "seo-social",
          "name": "Social posts",
          "path": "backend/src/seo/social",
          "whatItDoes": "Turns an approved article or page into draft posts for LinkedIn, X, Instagram, Facebook, YouTube and Google Business Profile, then schedules and sends them.",
          "whyWeBuiltIt": "Agencies repurpose every article for social. Doing it by hand per platform is repetitive.",
          "howItWorks": "socialRepurpose.service.ts makes one grounded model call for all platforms (plain drafts without a model). socialPost.service.ts runs the state machine draft -> approved -> scheduled -> published in seo_social_posts. Delivery is a signed webhook to the customer's tool, direct posting, or by hand; the job seo-social-publish claims due posts with SKIP LOCKED so nothing is sent twice.",
          "interviewLine": "I built social repurposing where a person approves every post and delivery uses an HMAC-signed webhook with an idempotency key."
        },
        {
          "id": "seo-copilot",
          "name": "Copilot (question answering)",
          "path": "backend/src/seo/copilot",
          "whatItDoes": "Answers questions about one website using only the data the platform already stored for it.",
          "whyWeBuiltIt": "People want a quick answer like 'why did clicks drop' without opening five screens. But the answer must not be made up.",
          "howItWorks": "seoCopilot.service.ts collects facts (Search Console and GA4 rows, last crawl, opportunities, alerts, open work) and gives them to the model with sources and dates. Without a connected model it returns a rule-based answer. It is read-only and rate limited per user.",
          "interviewLine": "I built a copilot that answers only from stored facts with sources, and falls back to a rule-based answer when no model is connected."
        }
      ]
    },
    {
      "title": "AI search (AEO, GEO, llms.txt)",
      "modules": [
        {
          "id": "seo-aeo",
          "name": "AEO: answers and structured data",
          "path": "backend/src/seo/aeo",
          "whatItDoes": "Checks structured data coverage (schema markup that helps search engines read a page) and drafts JSON-LD such as Organization or FAQPage.",
          "whyWeBuiltIt": "Answer boxes and AI answers favour pages with clear structured data and direct answers.",
          "howItWorks": "aeoRules.ts finds FAQ, answer, snippet and entity opportunities from crawl and Search Console data. seoAeo.service.ts reports schema coverage per template and creates JSON-LD drafts as schema change-sets for approval.",
          "interviewLine": "I generate JSON-LD drafts from real page and query data and send them through the same approval flow as any other change."
        },
        {
          "id": "seo-geo",
          "name": "GEO: AI visibility",
          "path": "backend/src/seo/geo",
          "whatItDoes": "Asks AI engines buyer-style questions and records whether they name or cite the business. It also finds community threads.",
          "whyWeBuiltIt": "More people ask AI assistants instead of Google. Clients want a signal of whether they are mentioned.",
          "howItWorks": "aiEngines.ts has clients for OpenAI (web search tool), Perplexity and Gemini (Google search grounding) with timeouts and retries; keys are stored encrypted in seo_ai_engine_keys. Each answer is a seo_check_results row with mentions and cited sites. Reddit and web threads come through platform integrations. The result is labelled a sample, not a measurement, and the provider calls were checked against docs without a live call.",
          "interviewLine": "I built an AI visibility check across OpenAI, Perplexity and Gemini and I label it honestly as a sample, not a measurement."
        },
        {
          "id": "seo-llms",
          "name": "llms.txt builder",
          "path": "backend/src/seo/llms",
          "whatItDoes": "Builds /llms.txt and /llms-full.txt, Markdown files that tell AI assistants what the site is and which pages matter.",
          "whyWeBuiltIt": "It is a simple way to make a site readable for AI assistants, and writing it by hand goes stale.",
          "howItWorks": "llmsRules.ts picks up to 50 good pages from the latest crawl and the brand record and produces the same bytes for the same data. seoLlms.service.ts compares with what the site serves now and proposes one site_file change-set. It has no table of its own and never publishes itself.",
          "interviewLine": "I made the llms.txt generator deterministic so a new draft only appears when the site or the brand facts really changed."
        }
      ]
    },
    {
      "title": "Approvals, publishing and safety",
      "modules": [
        {
          "id": "seo-approvals",
          "name": "Change-sets and approvals",
          "path": "backend/src/seo/approvals",
          "whatItDoes": "Every change to a live site is a change-set that goes draft -> in review -> approved -> published, with rollback. This folder owns that flow.",
          "whyWeBuiltIt": "An SEO tool that edits client sites without sign-off can break a business. This is the safety gate.",
          "howItWorks": "changeSetMachine.ts is a pure state machine; seoApproval.service.ts writes seo_change_sets, seo_change_items and a log entry per step. publishers.ts defines live, manual or unavailable publishers, and a drift check confirms the live value has not changed before writing. seoChangeRisk.service.ts rates risk, and the off-by-default low-risk auto-approve (autoApproveRules.ts) needs a confirmed Brand Brain and pauses itself after rollbacks.",
          "interviewLine": "I built the approval flow as a tested state machine so nothing reaches a live site unless it was approved and passes a drift check."
        },
        {
          "id": "seo-autopilot",
          "name": "Autopilot and IndexNow",
          "path": "backend/src/seo/autopilot",
          "whatItDoes": "Per website, sets how much the system does alone: suggest, draft, or draft and send for review. It also sends IndexNow pings to Bing.",
          "whyWeBuiltIt": "Teams want routine drafting done for them, but with a clear limit on what automation may do.",
          "howItWorks": "seoAutopilot.service.ts reads the level in seo_projects.automation and the daily job seo-autopilot-daily creates drafts; every step is a row in seo_automation_runs. It never approves or publishes by itself. indexNow.ts checks the site's key file first and sends only the site's own URLs, up to 2,000 a day.",
          "interviewLine": "I built autopilot with three levels and it never approves or publishes; it only prepares work for a person."
        },
        {
          "id": "seo-edge",
          "name": "Cloudflare edge publishing",
          "path": "backend/src/seo/edge",
          "whatItDoes": "Puts approved title, description, canonical, schema and redirect changes live through a Cloudflare Worker, without touching the site's code.",
          "whyWeBuiltIt": "Many sites (custom, Next.js) have no CMS we can write to. The edge lets approved fixes go live anyway.",
          "howItWorks": "edgeRules.ts compiles approved items into per-path rules, and cloudflareClient.ts writes them to Workers KV through the Cloudflare REST API. workerTemplate.ts is the Worker that rewrites the HTML head and fails open on any error. Tokens are encrypted in seo_edge_integrations, pushed values are in seo_edge_rules, and there is a kill switch and rollback.",
          "interviewLine": "I wrote a Cloudflare Worker that applies approved SEO changes at the edge and fails open so it can never take the site down."
        },
        {
          "id": "seo-shopify",
          "name": "Shopify SEO",
          "path": "backend/src/seo/shopify",
          "whatItDoes": "Connects a Shopify store, mirrors products, collections and redirects with an SEO score, and publishes approved fixes.",
          "whyWeBuiltIt": "For shops, SEO fields live in Shopify, not in page HTML. Fixes must be written there.",
          "howItWorks": "seoShopifyOAuth.service.ts and shopifyOAuth.ts handle install with signed callbacks; the token is stored encrypted in seo_shopify_stores. seoShopify.service.ts mirrors data into seo_shop_products, seo_shop_collections and seo_shop_redirects. shopifyPublisher.ts writes only approved items and logs every write in seo_write_log.",
          "interviewLine": "I integrated Shopify so SEO fixes are written only after approval and every write is logged and can be rolled back."
        },
        {
          "id": "seo-wordpress",
          "name": "WordPress drafts",
          "path": "backend/src/seo/wordpress",
          "whatItDoes": "Sends approved changes to WordPress as drafts or autosaves. It never publishes, schedules or deletes in WordPress.",
          "whyWeBuiltIt": "Most client sites run WordPress. Drafts give the speed without the risk of changing a live post.",
          "howItWorks": "wpClient.ts calls the WordPress REST API over https with the SSRF guard, using an application password stored encrypted in seo_wp_connections. New content becomes a draft, a live post gets an autosave, and anything else is marked apply by hand. Mappings are in seo_wp_posts.",
          "interviewLine": "I limited the WordPress integration to drafts and autosaves, so a person always clicks Update on the live post."
        },
        {
          "id": "seo-shopping",
          "name": "Google Shopping feed",
          "path": "backend/src/seo/shopping",
          "whatItDoes": "Builds a clean product feed for free Google Shopping listings and explains what stops products from showing.",
          "whyWeBuiltIt": "Shops lose free listings because of small feed errors like bad barcodes or prices.",
          "howItWorks": "Products come from Shopify (GraphQL), from Product schema on crawled pages, or from an existing feed URL. feedRules.ts validates and applies safe format fixes, and the feed is served at a public address protected by a token. merchantClient.ts only reads Google Merchant API statuses. Config and products are in seo_merchant_configs and seo_merchant_products.",
          "interviewLine": "I built a product feed that Google fetches from us, so the app never writes into the Merchant Center account."
        },
        {
          "id": "seo-privacy",
          "name": "Privacy: export, erase and data flows",
          "path": "backend/src/seo/privacy",
          "whatItDoes": "Exports everything held for an organization, erases a website, an organization or one person's identifiers, and lists every outside party data is sent to.",
          "whyWeBuiltIt": "Customers can ask for their data or for deletion. Without this there is no safe, complete way to do it.",
          "howItWorks": "exportData.ts streams all SEO tables as NDJSON and hides secret columns. seoPurge.service.ts follows the foreign keys (purgePlan.ts) to delete every row of a website and writes seo_purge_log. personErase.ts replaces user ids with 'erased-user', and archiveCredentials.ts removes stored logins when a website is archived.",
          "interviewLine": "I built export and erase paths that are driven by the registered tables, so a new table is covered automatically."
        },
        {
          "id": "seo-demo",
          "name": "Demo mode",
          "path": "backend/src/seo/demo",
          "whatItDoes": "With DEMO_MODE on, loads two sample websites and sample numbers, and blocks every write to outside systems.",
          "whyWeBuiltIt": "It lets someone try the product safely without Screaming Frog or any connected account.",
          "howItWorks": "seoDemo.service.ts loads a saved Screaming Frog export through the real import and audit, adds 120 days of sample Search Console and GA4 figures and 5 prepared change-sets. demoMode.ts makes each outside client refuse writes with the message 'Simulated in Live Demo mode', and skips AI and paid calls. The figures are sample data and labelled as such.",
          "interviewLine": "I added a demo mode that runs the real import and audit on a saved export but refuses every outside write."
        }
      ]
    },
    {
      "title": "Monitoring, reporting and ROI",
      "modules": [
        {
          "id": "seo-monitor",
          "name": "Daily monitoring",
          "path": "backend/src/seo/monitor",
          "whatItDoes": "Once per local day, compares yesterday's Search Console numbers with the day before for a list of websites and notifies followers.",
          "whyWeBuiltIt": "Agencies check many sites every morning. This does the routine comparison for them.",
          "howItWorks": "The job seo-daily-monitoring runs each schedule in seo_monitor_schedules, refreshes stale Search Console data, applies monitorRules.ts, and stores a frozen snapshot in seo_monitor_reports. An optional AI summary is kept only if every figure in it matches the report facts. Notification is in-app only.",
          "interviewLine": "I built a daily monitoring job that keeps an AI summary only when every number in it matches the stored facts."
        },
        {
          "id": "seo-performance",
          "name": "Organic performance history",
          "path": "backend/src/seo/performance",
          "whatItDoes": "Keeps weekly and monthly snapshots of search performance, compares periods, and investigates keyword drops.",
          "whyWeBuiltIt": "Google keeps limited history. Clients ask 'what changed and why' across months.",
          "howItWorks": "seoPerformance.service.ts builds seo_period_snapshots from synced rows, classifies keywords and pages (new, lost, declining), and writes drop investigations to seo_keyword_investigations with Google update records in seo_google_updates. campaignVisits.service.ts asks GA4 for visits from posts and ads on demand. It is read-only.",
          "interviewLine": "I store frozen weekly and monthly snapshots so period comparisons stay stable even after Google's data changes."
        },
        {
          "id": "seo-alerts",
          "name": "Alerts and weekly digest",
          "path": "backend/src/seo/alerts",
          "whatItDoes": "Raises built-in alerts (for example a big drop in clicks) and sends an opt-in weekly digest email.",
          "whyWeBuiltIt": "Problems should find the person, not wait until someone opens a dashboard.",
          "howItWorks": "seoAlert.service.ts listens after crawls, syncs and index checks, keeps one open row per project and dedupe key in seo_alerts, and resolves it when the condition clears. seoDigest.service.ts sends the Monday email through the platform's system mailer to users in seo_digest_subscriptions.",
          "interviewLine": "I made alerts dedupe on a key and close themselves when the condition clears, so the list stays honest."
        },
        {
          "id": "seo-today",
          "name": "Today queue",
          "path": "backend/src/seo/today",
          "whatItDoes": "One list across every client showing what needs a person now: approvals, alerts, overdue tasks, failing connections.",
          "whyWeBuiltIt": "An agency user with many clients needs one starting point each morning.",
          "howItWorks": "seoToday.service.ts reads the organization's projects (capped list) and collects items from change-sets, alerts, tasks, connections and draft plans. It is read-only; each item links to the screen where it is handled.",
          "interviewLine": "I built a read-only Today screen that gathers every pending decision across all clients."
        },
        {
          "id": "seo-reports",
          "name": "Client reports",
          "path": "backend/src/seo/reports",
          "whatItDoes": "Creates white-label weekly and monthly reports as frozen snapshots, with HTML, PDF and email.",
          "whyWeBuiltIt": "Reporting to clients is a fixed monthly job. A frozen snapshot means the report never changes after it was sent.",
          "howItWorks": "seoReports.service.ts collects figures with their source into seo_reports (draft -> approved -> sent). reportBuilder.ts builds escaped HTML, render/renderer.ts makes the PDF with JavaScript off, and email goes through the platform mailer to the client's saved recipients. Scheduled reports are created as drafts only.",
          "interviewLine": "I store reports as frozen snapshots where every figure carries its source, and a person approves before anything is emailed."
        },
        {
          "id": "seo-roi",
          "name": "ROI and lead log",
          "path": "backend/src/seo/roi",
          "whatItDoes": "Tracks SEO costs and leads and works out return on investment and payback time.",
          "whyWeBuiltIt": "Clients ask whether SEO pays for itself. This gives a clear calculation with its assumptions.",
          "howItWorks": "roiRules.ts is pure: value basis, a guard against counting GA4 form leads twice, cumulative ROI and a lead CSV parser. seoRoi.service.ts stores seo_roi_settings, seo_roi_costs and seo_leads and builds the report block.",
          "interviewLine": "I kept the ROI maths in pure functions with a guard against double counting leads."
        },
        {
          "id": "seo-conversion",
          "name": "Conversion funnel",
          "path": "backend/src/seo/conversion",
          "whatItDoes": "Joins Search Console pages with GA4 landing pages to show the funnel from search to conversion and suggests fixes.",
          "whyWeBuiltIt": "Traffic alone is not the goal. This shows which pages get searches but do not convert.",
          "howItWorks": "seoConversion.service.ts joins seo_gsc_rows and seo_ga4_rows on the URL path. conversionRules.ts creates ctr, landing_fix and conversion opportunities with a value estimate from GA4 revenue or the client's own economics saved on seo_clients.",
          "interviewLine": "I join Search Console and GA4 by landing page to point at pages that get impressions but lose the visitor."
        },
        {
          "id": "seo-outcomes",
          "name": "Outcomes: did it work?",
          "path": "backend/src/seo/outcomes",
          "whatItDoes": "For every published change, compares the page's search numbers before and after at 14, 30 and 60 days.",
          "whyWeBuiltIt": "Without a follow-up nobody knows whether a change helped. This closes the loop.",
          "howItWorks": "The job seo-outcomes-daily reads stored seo_gsc_rows only and writes one row per change-set, page and window in seo_change_outcomes, never updated. outcomeRules.ts gives a verdict (improved, declined, no change, insufficient data). It states this is an observed comparison, not proof of cause.",
          "interviewLine": "I measure each published change before and after from stored data and I say clearly it is a comparison, not proof of cause."
        },
        {
          "id": "seo-usage",
          "name": "Usage metering and quotas",
          "path": "backend/src/seo/usage",
          "whatItDoes": "Records what each organization consumed (AI calls, paid data calls) and can enforce monthly limits.",
          "whyWeBuiltIt": "AI and data providers cost money per call. Without metering one customer can run up a bill unnoticed.",
          "howItWorks": "seoUsage.service.ts appends rows to the usage events table and never blocks the action it measures. Provider clients report through providerCall.ts into this sink. paidSchedules.service.ts keeps scheduled paid work opt-in per website; monthly quotas are optional environment settings.",
          "interviewLine": "I added append-only usage metering so every paid or AI call is attributed to an organization and website."
        }
      ]
    },
    {
      "title": "Clients and agency",
      "modules": [
        {
          "id": "seo-clients",
          "name": "Clients and engagements",
          "path": "backend/src/seo/clients",
          "whatItDoes": "Stores the agency's clients and the type of work agreed with each (organic only, or SEO plus paid).",
          "whyWeBuiltIt": "An agency manages many clients, each with several websites. The data needs that structure.",
          "howItWorks": "seoClient.service.ts reads and writes seo_clients and seo_engagements, always filtered by app and organization; another organization's client answers 404. client.validation.ts checks input.",
          "interviewLine": "I scope every client query by app and organization so one agency can never see another's clients."
        },
        {
          "id": "seo-agency",
          "name": "Agency dashboard",
          "path": "backend/src/seo/agency",
          "whatItDoes": "Read-only views across all clients: dashboard, comparison, global task queue, alerts and team workload.",
          "whyWeBuiltIt": "A manager needs the whole portfolio on one screen, not one website at a time.",
          "howItWorks": "seoAgency.service.ts runs aggregate queries over projects, tasks, alerts and synced data, scoped to the caller's app and organization. It writes nothing.",
          "interviewLine": "I built the agency views as read-only aggregates across every client of the organization."
        },
        {
          "id": "seo-local",
          "name": "Local SEO",
          "path": "backend/src/seo/local",
          "whatItDoes": "Reads Google Business Profile locations and reviews, checks name-address-phone consistency, and drafts review replies.",
          "whyWeBuiltIt": "Local businesses depend on their Google profile and reviews more than on their website.",
          "howItWorks": "gbpClient.ts makes GET-only calls to the Business Profile APIs through the Google OAuth grant. seoLocal.service.ts audits the profile, raises alerts for negative reviews, and puts reply drafts into a change-set that a person posts by hand after approval. gbpPosts.ts can post an approved post.",
          "interviewLine": "I kept the Business Profile integration read-only for reviews, with reply drafts going through approval."
        },
        {
          "id": "seo-calendar",
          "name": "Working calendar",
          "path": "backend/src/seo/calendar",
          "whatItDoes": "One calendar of working days, holidays and time zone, per workspace with per-website overrides.",
          "whyWeBuiltIt": "Task due dates must not land on a holiday or weekend. One calendar keeps every plan consistent.",
          "howItWorks": "workCalendar.ts is pure date logic. workCalendar.service.ts merges default, workspace (seo_workspace_calendars) and website (seo_projects.work_calendar) settings in that order.",
          "interviewLine": "I put all working-day logic in one pure module so every plan and task uses the same calendar."
        },
        {
          "id": "seo-setup",
          "name": "Project setup and readiness",
          "path": "backend/src/seo/setup",
          "whatItDoes": "Checks the setup inputs of a website (countries, languages, plan length) and lists what is still missing before a project can be generated.",
          "whyWeBuiltIt": "Starting a long generation run with missing inputs wastes time and gives a poor plan.",
          "howItWorks": "projectSetup.ts validates country and language codes. readiness.ts returns required and optional items; required ones block generation with a 409 that names what is missing. Both are pure functions.",
          "interviewLine": "I added a readiness check so the generator refuses to start and tells the user exactly what is missing."
        }
      ]
    },
    {
      "title": "Platform plumbing",
      "modules": [
        {
          "id": "seo-entities",
          "name": "Database entities",
          "path": "backend/src/seo/entities",
          "whatItDoes": "The TypeORM classes that describe every SEO table, about 93 of them, all named seo_*.",
          "whyWeBuiltIt": "One typed definition per table keeps queries safe and lets export and erase find every table automatically.",
          "howItWorks": "Each *.entity.ts file maps one table, and index.ts registers them. They live in a separate SEO database and schema through config/seoDataSource.ts. Tables are created by idempotent migration scripts, not by automatic sync in production.",
          "interviewLine": "I keep the SEO app in its own Postgres schema with one typed entity per table and repeatable migrations."
        },
        {
          "id": "seo-db",
          "name": "Bulk database helper",
          "path": "backend/src/seo/db",
          "whatItDoes": "One helper that updates many rows in a single SQL statement.",
          "whyWeBuiltIt": "Updating thousands of rows one by one after a crawl is slow and holds locks longer.",
          "howItWorks": "bulk.ts bulkUpdateById builds UPDATE ... FROM jsonb_to_recordset with the values as one bound parameter, in chunks of 1,000. Table and column names are checked against a strict pattern and never come from user input.",
          "interviewLine": "I replaced per-row updates with one set-based update using a bound JSON parameter."
        },
        {
          "id": "seo-http",
          "name": "HTTP safety helpers",
          "path": "backend/src/seo/http",
          "whatItDoes": "Shared helpers for safe outgoing calls, rate limits and paging of large lists.",
          "whyWeBuiltIt": "Without them a user could point the server at its own network, run up AI costs, or request a list too big to return.",
          "howItWorks": "apiFetch.ts and guardedFetch.ts add timeouts, https only and public addresses only. routeLimits.ts and userRateLimit.ts limit AI and paid endpoints per organization and user. keysetPaging.ts and listCap.ts page big reads with a cursor, and serverAdmin.ts decides who may change machine-wide settings.",
          "interviewLine": "I centralised SSRF protection, rate limits and cursor paging so every endpoint gets them the same way."
        },
        {
          "id": "seo-jobs",
          "name": "Background jobs",
          "path": "backend/src/seo/jobs",
          "whatItDoes": "The list of all scheduled SEO jobs and the code that makes them reliable.",
          "whyWeBuiltIt": "Crawls, syncs, reports and checks must run on time, and must not run twice when there are several servers.",
          "howItWorks": "index.ts registers the SEO jobs as system jobs on the host platform's scheduler, which claims a row with SKIP LOCKED. jobState.ts keeps failure counters and back-off in seo_job_state, startupRetry.ts retries start-up until the database answers, and runPool.ts handles a few websites at a time within a time budget.",
          "interviewLine": "I run all scheduled work through the platform scheduler with row claims, heartbeats and back-off so jobs never double-run."
        },
        {
          "id": "seo-retention",
          "name": "Data retention",
          "path": "backend/src/seo/retention",
          "whatItDoes": "A daily job that removes page-by-page detail of old crawls and erases long-archived websites. It is off unless configured.",
          "whyWeBuiltIt": "Crawl detail grows without limit. Without cleanup the database gets slow and costly.",
          "howItWorks": "crawlSelection.ts decides which crawls keep their detail (the newest, the baseline, ones an open issue points to). crawlRetention.ts deletes seo_pages, seo_links and seo_issues rows in batches and marks the crawl pruned; the crawl row and counts stay. There is a dry-run setting.",
          "interviewLine": "I built retention so old crawls lose their detail rows but keep their history, and it does nothing until switched on."
        },
        {
          "id": "seo-core-files",
          "name": "Core services, controllers and events",
          "path": "backend/src/seo",
          "whatItDoes": "The loose top-level files: the REST routes and controllers, the project, crawl and audit services, and small shared pieces like events and notifications.",
          "whyWeBuiltIt": "They are the entry point of the app. Every screen request passes through these routes and services.",
          "howItWorks": "seo.routes.ts mounts all seo.*.controller.ts handlers under /api/{appId}/{orgId}/seo with auth and permission checks; seo.validation.ts parses input. seoProject.service.ts, seoCrawl.service.ts and seoAudit.service.ts run the core flow. events.ts and automation.ts fire in-process events like crawl.finished, notify.ts uses the platform bell, provenance.ts labels where each data point came from, and orgCredentials.ts reads the organization's stored API keys.",
          "interviewLine": "I kept the core thin: routes validate and check permission, services do the work, and an in-process event bus lets other modules react after a crawl."
        },
        {
          "id": "host-platform",
          "name": "Host platform (auth, tenancy, scheduler)",
          "path": "backend/src",
          "whatItDoes": "The larger multi-tenant platform the SEO app sits on. It provides sign-in, organizations, permissions, the job scheduler, notifications and email.",
          "whyWeBuiltIt": "The SEO app reuses these instead of building its own login, tenancy and cron system.",
          "howItWorks": "Requests go through middleware/securityMiddleware.ts, authenticationMiddleware.ts and the organization and permission middlewares; routes are mounted at /api/:appId/:orgId so every query is filtered by organization. auth/ handles password sign-in (scrypt hashes) and Google sign-in. scheduler/ runs cron jobs with row claims. The platform also has no-code modules, workflows and email-marketing features that the SEO app does not use.",
          "interviewLine": "I built the SEO app as one module on a multi-tenant platform, reusing its auth, organization scoping and scheduler."
        },
        {
          "id": "frontend-seo",
          "name": "Frontend SEO screens",
          "path": "frontend/src/pages/SEO",
          "whatItDoes": "The React screens of the SEO app: overview, technical SEO, keywords, content, performance, workflow and approvals, settings and more.",
          "whyWeBuiltIt": "It is how people see issues, approve changes and run checks. Without it the backend is only an API.",
          "howItWorks": "Built with React 18, Vite and Ant Design. Typed API clients in frontend/src/api (seoApi.ts and others) call the backend, with TanStack Query for data loading. seoNav.tsx defines the menu and the URL keeps one tab key so every screen is linkable. Some tabs marked 'soon' show a module preview instead of a working screen.",
          "interviewLine": "I built the SEO screens in React with typed API clients and a single URL tab key so every view can be linked."
        }
      ]
    }
  ]
};
