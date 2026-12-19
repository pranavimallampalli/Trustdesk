/**
 * Formats an ISO or SQLite UTC timestamp into a concise reviewer-friendly label.
 * Returns null when absent so callers can omit empty placeholders gracefully.
 */
export function formatDecisionTimestamp(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  // Normalize SQLite "YYYY-MM-DD HH:MM:SS" to UTC ISO
  const normalized =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw) && !raw.endsWith('Z')
      ? `${raw.replace(' ', 'T')}Z`
      : raw;

  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return raw.slice(0, 19).replace('T', ' ');
  }

  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} · ${hh}:${mm} UTC`;
}
