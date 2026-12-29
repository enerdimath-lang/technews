"use client";

import { Briefcase, Download, Inbox, LogOut, Menu, MessagesSquare, Presentation, Radar, Search, Send, UserPlus, Zap, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "@/modules/shared/components/client";
import { ThemeSwitcher } from "@/modules/shared/components/ThemeSwitcher";

/** The modules, grouped the way the day goes: read, find work, practise, show your work. */
type Item = { href: string; label: string; short: string; icon: LucideIcon; /** Shown in the phone's bottom bar. */ tab: boolean };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Every day", items: [
    { href: "/", label: "Tech Radar", short: "Radar", icon: Radar, tab: true },
    { href: "/opportunities", label: "Opportunities", short: "Jobs", icon: Briefcase, tab: true },
    { href: "/growth", label: "Mentor & Gym", short: "Mentor", icon: MessagesSquare, tab: true },
  ] },
  { title: "Find and reach out", items: [
    { href: "/finder", label: "Job Finder", short: "Finder", icon: Search, tab: true },
    { href: "/outreach", label: "Job & Retainer Copilot", short: "Copilot", icon: Send, tab: false },
    { href: "/linkedin", label: "LinkedIn notes", short: "LinkedIn", icon: UserPlus, tab: false },
  ] },
  { title: "Your work", items: [
    { href: "/portfolio", label: "Portfolio & Roadmap", short: "Portfolio", icon: Presentation, tab: true },
    { href: "/briefings", label: "Saved notes", short: "Notes", icon: Inbox, tab: false },
  ] },
];
const ITEMS = GROUPS.flatMap((g) => g.items);

const EXPORTS = [
  { href: "/api/export", label: "Everything (JSON)" },
  { href: "/api/export?format=csv&table=opportunities", label: "Opportunities (CSV)" },
  { href: "/api/export?format=csv&table=linkedin", label: "LinkedIn connections (CSV)" },
  { href: "/api/export?format=csv&table=accountability", label: "Accountability log (CSV)" },
  { href: "/api/export?format=csv&table=debriefs", label: "Interview notes (CSV)" },
  { href: "/api/export?format=csv&table=wins", label: "Career wins (CSV)" },
];

const signOut = async () => {
  // Without a session, reloading leads to the sign-in page.
  await api("/api/auth/logout", "POST").catch(() => null);
  window.location.reload();
};

/** A menu that closes on Escape, on a click outside it, and when one of its links is used. */
function Menu_({ label, icon, align, children }: { label: string; icon: React.ReactNode; align: "up" | "down"; children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !el.contains(event.target as Node)) {
        el.open = false;
        if (event instanceof KeyboardEvent) el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  return (
    <details ref={menu} className="relative">
      <summary aria-label={label} title={label} className="btn-icon list-none [&::-webkit-details-marker]:hidden">{icon}</summary>
      <div onClick={(e) => { if ((e.target as HTMLElement).closest("a") && menu.current) menu.current.open = false; }} className={`card absolute z-50 w-64 p-1.5 shadow-xl ${align === "up" ? "bottom-full left-0 mb-2" : "top-full right-0 mt-2"}`}>{children}</div>
    </details>
  );
}

const menuLink = "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium hover:bg-sunken";

function ExportLinks() {
  return <>{/* Plain links: these are file downloads from a route handler, not pages. */}{EXPORTS.map(({ href, label }) => <a key={href} href={href} download className={menuLink}>{label}</a>)}</>;
}

/** The radar mark, drawn in the theme's accent colour. */
function Logo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={`shrink-0 ${className}`}>
      <rect width="32" height="32" rx="8" className="fill-accent" />
      <g fill="none" strokeWidth="2.4" strokeLinecap="round" className="stroke-on-accent"><path d="M7 22a10 10 0 0 1 10-13" /><path d="M12 23a5.5 5.5 0 0 1 6-8" /><path d="M18 22 25 8" /></g>
      <circle cx="18" cy="22" r="2.6" className="fill-on-accent" />
    </svg>
  );
}

export function Nav() {
  const pathname = usePathname();
  const current = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  // A full page load, so the drill restarts even if the mentor is already open.
  const challenge = (className: string, text: React.ReactNode) => (
    <a href="/growth?sos=1" title="Five minutes of speaking practice instead of scrolling" className={`btn btn-primary ${className}`}><Zap size={16} />{text}</a>
  );
  return (
    <>
      {/* Desktop: modules down the left side. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface md:flex">
        <Link href="/" className="flex h-16 shrink-0 items-center gap-2.5 px-5 text-lg font-bold tracking-tight">
          <Logo className="size-8" />Command Center
        </Link>
        <nav aria-label="Modules" className="flex-1 overflow-y-auto px-3 pb-4">
          {GROUPS.map((group) => (
            <div key={group.title} className="mt-4 first:mt-1">
              <p className="px-2 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">{group.title}</p>
              <ul className="grid gap-0.5">
                {group.items.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link href={href} aria-current={current(href) ? "page" : undefined} className="flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent">
                      <Icon size={18} />{label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="grid gap-3 border-t border-line p-3">
          {challenge("w-full px-2 text-[13px]", "5-Min Anti-Scroll Challenge")}
          <div className="flex items-center justify-between">
            <ThemeSwitcher />
            <div className="flex">
              <Menu_ label="Export a backup of your data" icon={<Download size={18} />} align="up"><ExportLinks /></Menu_>
              <button onClick={signOut} className="btn-icon" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
            </div>
          </div>
        </div>
      </aside>

      {/* Phone: a slim top bar and the five main modules along the bottom. */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-surface px-3 md:hidden">
        <Link href="/" className="mr-auto flex items-center gap-2 font-bold tracking-tight">
          <Logo className="size-7" />Command Center
        </Link>
        {challenge("min-h-9 px-3", "5-min")}
        <ThemeSwitcher compact />
        <Menu_ label="More" icon={<Menu size={20} />} align="down">
          {ITEMS.filter((item) => !item.tab).map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={menuLink}><Icon size={16} />{label}</Link>)}
          <p className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Export</p>
          <ExportLinks />
          <button onClick={signOut} className={`${menuLink} mt-1 w-full border-t border-line`}><LogOut size={16} />Sign out</button>
        </Menu_>
      </header>
      <nav aria-label="Modules" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {ITEMS.filter((item) => item.tab).map(({ href, short, icon: Icon }) => (
          <Link key={href} href={href} aria-current={current(href) ? "page" : undefined} className="flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-muted aria-[current=page]:text-accent">
            <Icon size={20} />{short}
          </Link>
        ))}
      </nav>
    </>
  );
}
