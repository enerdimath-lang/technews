"use client";

import { Check, Copy, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export const TONES: Record<string, string> = {
  violet: "text-violet", blue: "text-blue", amber: "text-amber", green: "text-green", red: "text-red",
};

export function ErrorText({ children }: { children: string | null }) {
  return children ? <p role="alert" className="mt-2 text-sm font-medium text-red">{children}</p> : null;
}

/** A modal. With `drawer` it slides in from the right at full height, which leaves the list behind it readable. */
export function Dialog({ title, open, onClose, drawer = false, children }: { title: string; open: boolean; onClose: () => void; drawer?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} onClick={(e) => e.target === ref.current && onClose()} className={`card overflow-y-auto ${drawer ? "m-0 ml-auto h-dvh max-h-dvh w-full max-w-lg rounded-none border-y-0 border-r-0 sm:rounded-l-2xl" : "max-h-[88dvh] w-[calc(100%-2rem)] max-w-xl"}`}>
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold">{title}</h2>
            <button type="button" onClick={onClose} className="btn-icon -mt-2 -mr-2" aria-label="Close"><X size={18} /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button type="button" onClick={copy} className="btn">
      {state === "copied" ? <Check size={16} /> : <Copy size={16} />}
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Select and copy" : label}</span>
    </button>
  );
}

export function EmptyState({ title, clearHref, children }: { title: string; clearHref?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-muted">{children}</div>}
      {clearHref && <Link href={clearHref} scroll={false} className="btn mt-4">Clear filters</Link>}
    </div>
  );
}
