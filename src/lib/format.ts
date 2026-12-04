export function shortSha(
  sha: string | null | undefined,
  fallback = "-------"
): string {
  return sha ? sha.slice(0, 7) : fallback;
}

/** Compact relative time for dashboard metadata. */
export function relativeTime(
  epochSeconds: number | null | undefined,
  now = Date.now()
): string {
  if (epochSeconds === null || epochSeconds === undefined) return "no commits";

  const delta = Math.max(0, now - epochSeconds * 1000);
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;

  const months = Math.floor(days / 30);
  return `${months}mo`;
}
