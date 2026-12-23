export function formatCount(value: number): string {
  const trim = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ""));
  if (value >= 999_500) return `${trim(value / 1e6)}M`;
  if (value >= 1000) return `${trim(value / 1000)}K`;
  return Math.round(value).toString();
}

export const formatRate = (value: number) => `${formatCount(value)}/s`;

export function formatPercent(share: number): string {
  // Never round a failure away: 99.96% must not read as 100%.
  const value = share * 100;
  if (value >= 99.995) return "100%";
  return value >= 99 ? `${(Math.floor(value * 100) / 100).toFixed(2)}%` : `${value.toFixed(value < 10 ? 1 : 0)}%`;
}

export function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

export function formatMoney(perHour: number): string {
  if (perHour >= 1000) return `$${formatCount(perHour)}`;
  return `$${perHour.toFixed(2)}`;
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
