"use client";

/** Shown when the root layout itself fails. It replaces the whole document, so it carries its own minimal styles. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0, padding: 24 }}>
        <title>Something went wrong</title>
        <main style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p>The page could not load. Your data is safe. Try again, and if it keeps happening check the server logs.</p>
          <button onClick={() => retry()} style={{ marginTop: 12, padding: "10px 16px", borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
