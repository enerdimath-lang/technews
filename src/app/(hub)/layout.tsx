import { Nav } from "@/modules/shared/components/Nav";
import { requirePageSession } from "@/modules/shared/api";
import { ensureStarterContent } from "@/modules/shared/starter";

export const dynamic = "force-dynamic";

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  await requirePageSession();
  // An empty database gets sample stories, sample leads and the roadmap, so no tab starts blank.
  await ensureStarterContent();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:font-medium">Skip to content</a>
      <Nav />
      <div className="md:pl-60">
        <main id="main" className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 md:px-8 md:pt-8 md:pb-16">{children}</main>
      </div>
    </>
  );
}
