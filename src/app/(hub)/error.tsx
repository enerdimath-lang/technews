"use client";

export default function HubError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-6">
      <h1 className="text-xl font-bold">This page could not load</h1>
      <p className="mt-2 text-muted">The database may be unreachable or not set up yet. Check DATABASE_URL, run <code>npm run db:migrate</code>, then try again.</p>
      <button onClick={() => retry()} className="btn btn-primary mt-4">Try again</button>
    </div>
  );
}
