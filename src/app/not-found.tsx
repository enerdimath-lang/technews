import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-bold">Page not found</h1>
        <Link href="/" className="btn btn-primary mt-4">Go to today&apos;s radar</Link>
      </div>
    </main>
  );
}
