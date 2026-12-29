const pad = (value: number): string => String(value).padStart(2, '0');

export function formatStamp(epochMs: number): string {
  const date = new Date(epochMs);
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${y}-${m}-${d} ${hh}:${mm}`;
}
