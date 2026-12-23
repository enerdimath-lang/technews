export type IngestResult = { fetched: number; saved: number; errors: string[]; allSourcesFailed: boolean };

/** Runs work over chunks of a list with at most `concurrency` chunks in flight. */
export async function inBatches<T, R>(items: T[], size: number, concurrency: number, work: (batch: T[]) => Promise<R>): Promise<R[]> {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  const results: R[] = new Array(chunks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, chunks.length) }, async () => {
      while (next < chunks.length) {
        const index = next++;
        results[index] = await work(chunks[index]!);
      }
    }),
  );
  return results;
}
