// Positions in a film, shared by the player and its seek preview.

export function covers(ranges: TimeRanges, at: number): boolean {
  for (let i = 0; i < ranges.length; i += 1) {
    if (ranges.start(i) - 0.25 <= at && at <= ranges.end(i) + 0.25) return true;
  }
  return false;
}

export function lastEnd(ranges: TimeRanges): number {
  return ranges.length ? ranges.end(ranges.length - 1) : 0;
}

export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
