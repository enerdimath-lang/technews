import type { Metadata } from "next";
import Link from "next/link";
import { FilterSelect, SearchBox } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { formatDay } from "@/modules/shared/dates";
import { textParam } from "@/modules/shared/params";
import { AutoEnrichButton, AutoRefresh, CsvImport, FindEmailsButton, RewriteDraftsButton, RewriteNotesButton, LinkedInCard, NeedsContactCard, ProgressBoard, ReadyCard, ReplyCard, ScheduledCard } from "@/modules/outreach/components/Copilot";
import { DAILY_TARGET, REGION_KEYS, TRACK_KEYS, TRACKS, type CompanyStatusKey } from "@/modules/outreach/constants";
import { SIZE_LABELS } from "@/modules/outreach/importer";
import { SENDING_STATUSES } from "@/modules/outreach/progress";
import { formatLocalSend, TIMEZONE_LABEL } from "@/modules/outreach/schedule";
import { countBrokenDrafts, countWithoutEmail, ensureFitScores, firstEmailPortfolioLine, getDashboard, linkedInQueue, listCompanies, runHistory } from "@/modules/outreach/service";

export const metadata: Metadata = { title: "Global Job & Retainer Copilot" };

const TABS = [
  { key: "ready", label: "Ready to approve" },
  { key: "scheduled", label: "Scheduled & follow-ups" },
  { key: "linkedin", label: `LinkedIn ${DAILY_TARGET}/day queue` },
  { key: "replies", label: "Replies & interviews" },
  { key: "history", label: "Daily run history" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const REPLY_STATUSES: CompanyStatusKey[] = ["replied", "interview_booked", "completed_closed"];
const RUN_LABEL = { running: "In progress", completed: "Completed", partial_error: "Needs a look" } as const;

type Params = Promise<{ tab?: string | string[]; targetTrack?: string | string[]; region?: string | string[]; size?: string | string[]; q?: string | string[] }>;

export default async function OutreachPage({ searchParams }: { searchParams: Params }) {
  await requirePageSession();
  const params = await searchParams;
  const tab: TabKey = TABS.find((t) => t.key === textParam(params.tab))?.key ?? "ready";
  const targetTrack = TRACK_KEYS.find((k) => k === textParam(params.targetTrack));
  const region = REGION_KEYS.find((k) => k === textParam(params.region));
  const companySize = [...SIZE_LABELS, "unknown"].find((k) => k === textParam(params.size));
  const search = textParam(params.q);
  const filter = { targetTrack, region, companySize, search, take: 60 };
  const filtered = Boolean(targetTrack || region || companySize || search);

  // Companies saved before fit scoring existed get their score here, from what is already stored.
  await ensureFitScores();
  const [dashboard, companies, queue, history, needContact] = await Promise.all([
    getDashboard(),
    tab === "ready" ? listCompanies({ ...filter, status: "draft_ready" })
      : tab === "scheduled" ? listCompanies({ ...filter, status: SENDING_STATUSES })
        : tab === "replies" ? listCompanies({ ...filter, status: REPLY_STATUSES }) : null,
    tab === "linkedin" ? linkedInQueue() : null,
    tab === "history" ? runHistory() : null,
    tab === "ready" ? listCompanies({ ...filter, status: "discovered", take: 20 }) : null,
  ]);
  const [brokenDrafts, withoutEmail] = tab === "ready" ? await Promise.all([countBrokenDrafts(), countWithoutEmail()]) : [0, 0];
  const { funnel } = dashboard;
  const counts: Record<TabKey, number | null> = {
    ready: funnel.draft_ready,
    scheduled: SENDING_STATUSES.reduce((sum, s) => sum + funnel[s], 0),
    linkedin: null,
    replies: REPLY_STATUSES.reduce((sum, s) => sum + funnel[s], 0),
    history: null,
  };
  const href = (key: TabKey) => `/outreach?${new URLSearchParams({ tab: key, ...(targetTrack ? { targetTrack } : {}), ...(region ? { region } : {}), ...(companySize ? { size: companySize } : {}), ...(search ? { q: search } : {}) })}`;

  return (
    <>
      <AutoRefresh />
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Global Job & Retainer Copilot</h1>
        <p className="mt-1 max-w-3xl text-muted">
          {DAILY_TARGET} remote startups and agencies a day across the US, UK and EU. n8n collects them and sends the email in each company&apos;s own morning. You approve every pitch and do LinkedIn by hand.
        </p>
      </div>

      <ProgressBoard today={dashboard.today} readyToApprove={dashboard.readyToApprove} nextSend={dashboard.nextSend} collectorConfigured={dashboard.collectorConfigured} />

      {dashboard.sendSchedule.length > 0 && (
        <p className="mb-5 text-sm text-muted">
          <span className="font-semibold text-ink">Send queue, next 48 hours: </span>
          {dashboard.sendSchedule.map((s) => `${TIMEZONE_LABEL[s.timezone] ?? s.timezone}: ${s.queued} queued, next at ${formatLocalSend(s.next, s.timezone)}`).join(" · ")}
        </p>
      )}
      <nav aria-label="Action queues" className="scrollbar-none -mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map((t) => (
          <Link key={t.key} href={href(t.key)} scroll={false} aria-current={tab === t.key ? "page" : undefined} className="flex min-h-9 shrink-0 items-center rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:bg-sunken aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-page">
            {t.label}{counts[t.key] !== null && ` (${counts[t.key]})`}
          </Link>
        ))}
      </nav>

      {companies && (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            <FilterSelect name="targetTrack" label="Track" options={[{ value: "", label: "All tracks" }, ...TRACK_KEYS.map((k) => ({ value: k, label: TRACKS[k] }))]} />
            <FilterSelect name="region" label="Country or region" options={[{ value: "", label: "All regions" }, ...REGION_KEYS.map((k) => ({ value: k, label: k === "GLOBAL" ? "Global" : k }))]} />
            <FilterSelect name="size" label="Company size" options={[{ value: "", label: "All sizes" }, ...SIZE_LABELS.map((s) => ({ value: s, label: `${s} people` })), { value: "unknown", label: "Size unknown" }]} />
            <SearchBox placeholder="Search company, role, person or email" />
          </div>
          {tab === "ready" && <CsvImport />}
          {brokenDrafts > 0 && <RewriteDraftsButton broken={brokenDrafts} />}
          {withoutEmail > 0 && <FindEmailsButton without={withoutEmail} />}
          {companies.items.length ? (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {companies.items.map((c) => tab === "ready" ? <ReadyCard key={c.id} company={c} portfolioLine={firstEmailPortfolioLine(c).trim()} /> : tab === "scheduled" ? <ScheduledCard key={c.id} company={c} /> : <ReplyCard key={`${c.id}:${c.notes}`} company={c} />)}
            </div>
          ) : (
            <EmptyState title={filtered ? "Nothing matches these filters" : tab === "ready" ? "No drafts are waiting" : tab === "scheduled" ? "Nothing is scheduled" : "No replies yet"} clearHref={filtered ? `/outreach?tab=${tab}` : undefined}>
              {tab === "ready" ? "Drafts appear here after n8n collects companies (7:30 AM IST) and finds their founders. Press Run collector now to start it yourself."
                : tab === "scheduled" ? "Approve a draft and it gets a send time in the company's local morning, 9:00 to 11:30."
                  : "When someone answers, n8n stops their follow-ups and they show up here."}
            </EmptyState>
          )}
          {needContact && needContact.items.length > 0 && (
            <section className="mt-8">
              <h2 className="text-xl font-bold">Waiting for a contact <span className="font-normal text-muted">({needContact.total})</span></h2>
              <p className="mt-1 mb-4 text-sm text-muted">The button reads each company&apos;s YC page for the founder and LinkedIn link, and its website for a real email. No address is ever guessed: with none on the site, the founder goes to the LinkedIn queue only. n8n does the same every morning (workflow 02). You can also add the person yourself.</p>
              <AutoEnrichButton waiting={needContact.total} />
              <div className="grid items-start gap-4 lg:grid-cols-2">{needContact.items.map((c) => <NeedsContactCard key={c.id} company={c} />)}</div>
            </section>
          )}
          {companies.total > companies.items.length && <p className="mt-4 text-sm text-muted">Showing {companies.items.length} of {companies.total}. Use the filters to narrow the list.</p>}
        </>
      )}

      {queue && (
        <div className="grid gap-8">
          <section>
            <h2 className="text-xl font-bold">Today&apos;s connection requests <span className="font-normal text-muted">({queue.doneToday} of {DAILY_TARGET} done)</span></h2>
            <p className="mt-1 mb-4 text-sm text-muted">Copy the note, open the profile, press Connect and paste. Then mark it done. The list stops at {DAILY_TARGET} a day to keep your account safe.</p>
            <div className="mb-4"><RewriteNotesButton /></div>
            {queue.todo.length ? <div className="grid items-start gap-4 lg:grid-cols-2">{queue.todo.map((c) => <LinkedInCard key={`${c.id}:${c.linkedinStatus}`} contact={c} />)}</div>
              : <EmptyState title={queue.left === 0 ? `All ${DAILY_TARGET} done for today` : "No one is waiting"}>{queue.left === 0 ? "Come back tomorrow for the next batch." : "People appear here once n8n finds their LinkedIn profile."}</EmptyState>}
          </section>
          {queue.followUps.length > 0 && (
            <section>
              <h2 className="text-xl font-bold">Requests you sent</h2>
              <p className="mt-1 mb-4 text-sm text-muted">When someone accepts, send the follow-up DM. A reply here also stops their emails.</p>
              <div className="grid items-start gap-4 lg:grid-cols-2">{queue.followUps.map((c) => <LinkedInCard key={`${c.id}:${c.linkedinStatus}`} contact={c} />)}</div>
            </section>
          )}
        </div>
      )}

      {history && (history.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs tracking-wide text-muted uppercase">
              <tr>{["Day", "Collected", "Contacts found", "Approved", "Emails sent", "Follow-ups", "LinkedIn", "Replies", "Status"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {history.map((run, i) => (
                <tr key={run.id}>
                  <th scope="row" className="px-4 py-3 font-medium whitespace-nowrap">{formatDay(run.date)}</th>
                  {[run.companiesCollected, run.emailsEnriched, run.emailsApproved, run.emailsSent, run.followupsSent, run.linkedinCompleted, run.repliesReceived].map((n, j) => <td key={j} className="px-4 py-3">{n}</td>)}
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`chip ${run.runStatus === "completed" ? "bg-accent text-on-accent" : run.runStatus === "partial_error" ? "bg-red text-page" : ""}`}>
                      {run.runStatus === "running" && i > 0 ? "Not finished" : RUN_LABEL[run.runStatus]}
                    </span>
                    {run.sendFailures > 0 && <span className="ml-2 text-red">{run.sendFailures} failed</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="No runs yet">Each day&apos;s totals are kept here once the first companies arrive.</EmptyState>)}
    </>
  );
}
