/** Green from 75, amber from 50, red below. No server-only imports, so client components can use it. */
export const fitTone = (score: number | null) => (score === null ? "none" : score >= 75 ? "high" : score >= 50 ? "medium" : "low");
