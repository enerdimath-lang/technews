"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";

export type Tool = { name: string; url: string; title: string };

/** Five equal cards on desktop. Below that, a swipeable row that always stops on a whole card. */
export function ToolsSpotlight({ tools }: { tools: Tool[] }) {
  const row = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState<"start" | "end" | null>("start");
  const onScroll = () => {
    const el = row.current;
    if (el) setEdge(el.scrollLeft < 8 ? "start" : el.scrollLeft + el.clientWidth > el.scrollWidth - 8 ? "end" : null);
  };
  const move = (direction: 1 | -1) => row.current?.scrollBy({ left: direction * row.current.clientWidth, behavior: "smooth" });
  return (
    <section aria-labelledby="tools" className="mb-8">
      <div className="mb-2 flex min-h-10 items-center justify-between">
        <h2 id="tools" className="font-bold">New tools spotlight</h2>
        <div className={`flex lg:hidden ${tools.length < 3 ? "hidden" : ""}`}>
          <button onClick={() => move(-1)} disabled={edge === "start"} aria-label="Previous tools" className="btn-icon"><ChevronLeft size={18} /></button>
          <button onClick={() => move(1)} disabled={edge === "end"} aria-label="More tools" className="btn-icon"><ChevronRight size={18} /></button>
        </div>
      </div>
      <ul ref={row} onScroll={onScroll} className="scrollbar-none flex snap-x snap-mandatory gap-3 overflow-x-auto lg:grid lg:grid-cols-5 lg:overflow-visible">
        {tools.map((tool) => (
          <li key={tool.name} className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start md:w-[calc((100%-1.5rem)/3)] lg:w-auto">
            <a href={tool.url} target="_blank" rel="noopener noreferrer" title={`${tool.name}: ${tool.title}`} className="card block h-full p-3.5 hover:border-muted">
              <span className="block truncate font-bold">{tool.name}</span>
              <span className="mt-1 line-clamp-3 text-sm text-muted">{tool.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
