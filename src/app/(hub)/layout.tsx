import { Nav } from "@/components/Nav";
import { requirePageSession } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  await requirePageSession();
  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 md:pb-16">{children}</main>
    </>
  );
}
