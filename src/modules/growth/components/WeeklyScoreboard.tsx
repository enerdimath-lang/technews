import { formatDay } from "@/modules/shared/dates";
import type { WeeklyScore } from "@/modules/growth/scoreboard";

const TARGETS = { applied: 10, pitches: 5, calls: 2, practiceDays: 5 } as const;

/** Four numbers about what left your desk this week. Shown above the Opportunities and Growth tabs. */
export function WeeklyScoreboard({ score }: { score: WeeklyScore }) {
  const tiles = [
    { key: "applied", label: "Jobs applied", value: score.applied, hint: "Listings you marked Applied" },
    { key: "pitches", label: "Client pitches sent", value: score.pitches, hint: "Freelance leads you marked Applied" },
    { key: "calls", label: "Live calls and interviews", value: score.calls, hint: "Debriefs you logged in the Growth Gym" },
    { key: "practiceDays", label: "Active practice days", value: score.practiceDays, hint: "Days with a finished speaking drill" },
  ] as const;
  return (
    <section aria-label="This week's output" className="card mb-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-bold">This week&apos;s output</h2>
        <p className="text-sm text-muted">{formatDay(score.start)} to {formatDay(score.end)}. Review it on Sunday.</p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ key, label, value, hint }) => (
          <div key={key} title={hint} className="rounded-xl bg-sunken px-3.5 py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 flex items-baseline gap-1.5">
              <span className={`text-3xl leading-none font-bold tabular-nums ${value >= TARGETS[key] ? "text-accent" : ""}`}>{value}</span>
              <span className="text-sm text-muted">of {TARGETS[key]}{key === "practiceDays" ? " days" : ""}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
