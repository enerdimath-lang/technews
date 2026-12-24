"use client";

import { Briefcase, Download, LogOut, MessagesSquare, Moon, Presentation, Radar, Sun, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "@/modules/shared/components/client";

const TABS = [
  { href: "/", label: "Tech Radar", short: "Radar", icon: Radar },
  { href: "/opportunities", label: "Opportunities", short: "Jobs", icon: Briefcase },
  { href: "/growth", label: "Mentor & Gym", short: "Mentor", icon: MessagesSquare },
  { href: "/portfolio", label: "Portfolio", short: "Portfolio", icon: Presentation },
];

const EXPORTS = [
  { href: "/api/export", label: "Everything (JSON)" },
  { href: "/api/export?format=csv&table=opportunities", label: "Opportunities (CSV)" },
  { href: "/api/export?format=csv&table=accountability", label: "Accountability log (CSV)" },
  { href: "/api/export?format=csv&table=debriefs", label: "Interview notes (CSV)" },
  { href: "/api/export?format=csv&table=wins", label: "Career wins (CSV)" },
];

export function Nav() {
  const pathname = usePathname();
  const exportMenu = useRef<HTMLDetailsElement>(null);
  // The menu closes on Escape, on a click outside it, and after a download starts.
  useEffect(() => {
    const close = (event: Event) => {
      const menu = exportMenu.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node)) {
        menu.open = false;
        if (event instanceof KeyboardEvent) menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  // Saved notes belong to the Radar, so that tab stays lit there.
  const current = (href: string) => (href === "/" ? pathname === "/" || pathname === "/briefings" : pathname.startsWith(href));
  const toggleTheme = () => {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {
      // Private browsing: the choice lasts until reload.
    }
  };
  const signOut = async () => {
    // Without a session, reloading leads to the sign-in page.
    await api("/api/auth/logout", "POST").catch(() => null);
    window.location.reload();
  };
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6 lg:gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 font-bold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="size-8" /><span className="hidden lg:inline">Command Center</span>
          </Link>
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {TABS.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-ink">{label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center">
            {/* A full page load, so the drill restarts even if the mentor is already open. */}
            <a href="/growth?sos=1" title="Five minutes of speaking practice instead of scrolling" className="btn btn-primary mr-2"><Zap size={16} /><span className="sm:hidden">5-min</span><span className="hidden sm:inline">5-Min Anti-Scroll Challenge</span></a>
            <details ref={exportMenu} className="relative">
              <summary className="btn list-none [&::-webkit-details-marker]:hidden" aria-label="Export a backup of your data"><Download size={16} /><span className="hidden sm:inline">Export</span></summary>
              <div className="card absolute right-0 z-40 mt-2 w-60 p-1.5 shadow-lg">
                {/* Plain links: these are file downloads from a route handler, not pages. */}
                {EXPORTS.map(({ href, label }) => <a key={href} href={href} download onClick={() => { if (exportMenu.current) exportMenu.current.open = false; }} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-sunken">{label}</a>)}
              </div>
            </details>
            <button onClick={toggleTheme} className="btn-icon ml-1" aria-label="Switch between light and dark mode">
              <Moon size={18} className="dark:hidden" /><Sun size={18} className="hidden dark:block" />
            </button>
            <button onClick={signOut} className="btn-icon" aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </div>
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map(({ href, short, icon: Icon }) => (
          <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className="flex flex-col items-center gap-1 py-2.5 text-xs font-medium text-muted aria-[current=page]:text-accent">
            <Icon size={20} />{short}
          </Link>
        ))}
      </nav>
    </>
  );
}
