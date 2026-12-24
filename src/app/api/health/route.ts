/** Liveness: the process is up and can answer. It touches nothing else, so it stays fast and never fails because of a dependency. */
export const dynamic = "force-dynamic";

export const GET = () => Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
