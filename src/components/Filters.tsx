"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

function useFilterParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete("show");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return { params, set, pending };
}

export function FilterPills({ name, label, options }: { name: string; label: string; options: { value: string; label: string }[] }) {
  const { params, set } = useFilterParam();
  const current = params.get(name) ?? "";
  return (
    <div role="group" aria-label={label} className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {options.map((o) => (
        <button key={o.value} aria-pressed={current === o.value} onClick={() => set(name, o.value)} className="min-h-9 shrink-0 rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:bg-sunken aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page">{o.label}</button>
      ))}
    </div>
  );
}

export function FilterSelect({ name, label, options }: { name: string; label: string; options: { value: string; label: string }[] }) {
  const { params, set } = useFilterParam();
  return (
    <select aria-label={label} value={params.get(name) ?? ""} onChange={(e) => set(name, e.target.value)} className="field w-auto grow sm:grow-0">
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function SearchBox({ placeholder }: { placeholder: string }) {
  const { params, set, pending } = useFilterParam();
  const [value, setValue] = useState(params.get("q") ?? "");
  const applied = params.get("q") ?? "";
  const [lastApplied, setLastApplied] = useState(applied);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Follow the URL when it changes elsewhere ("Clear filters", the back button), but never overwrite text being typed.
  if (applied !== lastApplied) {
    setLastApplied(applied);
    if (value.trim() === lastApplied) setValue(applied);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (text: string) => {
    setValue(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => set("q", text.trim()), 350);
  };
  return (
    <div className="relative w-full sm:w-72" aria-busy={pending}>
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input type="search" value={value} onChange={(e) => change(e.target.value)} maxLength={200} placeholder={placeholder} aria-label={placeholder} className="field pl-9" />
    </div>
  );
}
