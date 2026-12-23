"use client";

import { Briefcase, GraduationCap, Inbox, LogOut, Moon, Radar, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/components/client";

const TABS = [
  { href: "/", label: "Radar", icon: Radar },
  { href: "/opportunities", label: "Opportunities", icon: Briefcase },
  { href: "/learning", label: "Learning", icon: GraduationCap },
  { href: "/briefings", label: "Briefings", icon: Inbox },
];

export function Nav() {
  const pathname = usePathname();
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
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="size-8" /> Tech Radar
          </Link>
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {TABS.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-ink">{label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex">
            <button onClick={toggleTheme} className="btn-icon" aria-label="Switch between light and dark mode">
              <Moon size={18} className="dark:hidden" /><Sun size={18} className="hidden dark:block" />
            </button>
            <button onClick={signOut} className="btn-icon" aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </div>
      </header>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className="flex flex-col items-center gap-1 py-2.5 text-xs font-medium text-muted aria-[current=page]:text-accent">
            <Icon size={20} />{label}
          </Link>
        ))}
      </nav>
    </>
  );
}
