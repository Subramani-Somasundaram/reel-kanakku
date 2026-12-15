// Formats a stored watch date ("2026-12-11") for display: "11 Dec" within the
// current year, "11 Dec 2025" otherwise. Falls back to the raw value.
export function formatWatchDate(value, { alwaysYear = false } = {}) {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!m) return String(value);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return String(value);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(alwaysYear || !sameYear ? { year: 'numeric' } : {}),
  });
}
