type Param = string | string[] | undefined;

/** A search parameter as clean text. Repeated parameters and NUL bytes would otherwise make the database query throw. */
export const textParam = (value: Param) => (Array.isArray(value) ? value[0] : value)?.replaceAll("\0", "").trim().slice(0, 200) || undefined;

/** How many rows to show, from ?show=. Anything that is not a sensible whole number becomes one page. */
export function showParam(value: Param, page: number, max: number) {
  const n = Math.floor(Number(textParam(value)));
  return Number.isFinite(n) ? Math.min(Math.max(n, page), max) : page;
}
