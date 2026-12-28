import { db } from "@/modules/shared/db";
import { TRACKS } from "@/modules/shared/constants";
import { AddLearning } from "@/modules/growth/components/AddLearning";
import { RoadmapRow } from "@/modules/growth/components/RoadmapRow";

/** The earlier roadmap steps, steps you added and stories saved from the Tech Radar, with their ticks and notes. */
export async function ExtraReading() {
  const items = await db().learningItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const tracks = [...new Set([...TRACKS, ...items.map((i) => i.track)])];
  const doneCount = items.filter((i) => i.status === "COMPLETED").length;
  return (
    <section id="extra-reading" aria-labelledby="extra-reading-title" className="scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="extra-reading-title" className="text-xl font-bold tracking-tight">Extra reading and saved stories</h2>
          <p className="text-muted">{items.length ? `${doneCount} of ${items.length} steps done. ` : ""}Official documentation outside the curriculum, steps you add, and stories you save from the Tech Radar.</p>
        </div>
        <AddLearning tracks={tracks} />
      </div>
      <div className="grid gap-3">
        {tracks.map((track) => {
          const steps = items.filter((i) => i.track === track);
          if (!steps.length) return null;
          const done = steps.filter((i) => i.status === "COMPLETED").length;
          return (
            <details key={track} className="card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 sm:px-5 [&::-webkit-details-marker]:hidden">
                <h3 className="font-bold">{track}</h3>
                <p className="shrink-0 text-sm text-muted tabular-nums">{done} of {steps.length}</p>
              </summary>
              <ul className="divide-y divide-line border-t border-line">{steps.map((i) => <RoadmapRow key={i.id} item={i} />)}</ul>
            </details>
          );
        })}
      </div>
    </section>
  );
}
