// ── Shared pure utilities ─────────────────────────────────────────────────────

/**
 * Prepend the API base URL when the image path is server-relative (starts with "/").
 */
export function normalizeImageUrl(
  url: string | null,
  apiUrl: string,
): string | null {
  if (url === null) return null;
  return url.startsWith("/") ? `${apiUrl}${url}` : url;
}

/**
 * Format a date string as "Mon DD, YYYY" (e.g. "Jan 5, 2025").
 */
export function formatDemoDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Convert absolute pixel coordinate to a percentage of the viewport.
 * Returns 50 when either value is missing.
 */
export function pxToPercent(
  px: number | null,
  viewport: number | null,
): number {
  return px && viewport ? (px / viewport) * 100 : 50;
}

/**
 * Convert a percentage back to absolute pixels rounded to the nearest integer.
 * Returns null when viewport is not available.
 */
export function percentToPx(
  percent: number,
  viewport: number | null,
): number | null {
  return viewport ? Math.round((percent / 100) * viewport) : null;
}
