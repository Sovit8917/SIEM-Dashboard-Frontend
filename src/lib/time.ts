const BARE_ISO_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?$/;

/** Returns the browser's IANA timezone identifier (e.g. "Asia/Kolkata"). */
export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Returns a short timezone label (e.g. "IST" for India, or the browser's short name). */
export function getTimeZoneAbbr(date: Date = new Date()): string {
  const tz = getLocalTimeZone();
  if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IST';
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      timeZoneName: 'short',
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value || tz;
  } catch {
    return tz;
  }
}

/**
 * Parses a backend UTC timestamp (ISO string, SQL timestamp, epoch ms, or Date).
 * Bare timestamps without a trailing Z or offset are normalized as UTC.
 */
export function parseDate(input?: string | number | Date | null): Date | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === 'number') {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;
  const normalized = BARE_ISO_RE.test(trimmed) ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Formats a UTC timestamp into the user's local date and time. */
export function formatDateTime(
  input?: string | number | Date | null,
  options: { includeSeconds?: boolean; includeTz?: boolean } = {},
): string {
  const d = parseDate(input);
  if (!d) return '—';
  const { includeSeconds = true, includeTz = false } = options;
  const tz = getLocalTimeZone();
  const formatted = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    timeZone: tz,
  }).format(d);
  return includeTz ? `${formatted} ${getTimeZoneAbbr(d)}` : formatted;
}

/** Formats a UTC timestamp into the user's local time. */
export function formatTime(
  input?: string | number | Date | null,
  options: { includeSeconds?: boolean; includeTz?: boolean; hour12?: boolean } = {},
): string {
  const d = parseDate(input);
  if (!d) return '—';
  const { includeSeconds = true, includeTz = false, hour12 } = options;
  const tz = getLocalTimeZone();
  const formatted = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    ...(hour12 !== undefined ? { hour12 } : {}),
    timeZone: tz,
  }).format(d);
  return includeTz ? `${formatted} ${getTimeZoneAbbr(d)}` : formatted;
}

/** Formats the live header clock in the user's local timezone (e.g. "08:17:55 IST"). */
export function formatClock(date?: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${formatTime(date, { includeSeconds: true, hour12: false })} ${getTimeZoneAbbr(date)}`;
}

/** Formats a chart time bucket in the user's local timezone. */
export function formatBucket(iso: string | number, bucket: 'hour' | 'day' | 'minute'): string {
  const d = parseDate(iso);
  if (!d) return String(iso);
  const tz = getLocalTimeZone();
  if (bucket === 'day') {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: tz }).format(d);
  }
  if (bucket === 'minute') {
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(d);
  }
  return new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', timeZone: tz }).format(d);
}

/** Formats an hour-level label in the user's local timezone (used for heatmaps). */
export function formatHourBucket(input: string | number | Date): string {
  const d = parseDate(input);
  if (!d) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    timeZone: getLocalTimeZone(),
  }).format(d);
}

/** Formats a UTC timestamp as a relative age (e.g. "5m ago"). */
export function formatRelativeTime(input?: string | null): string {
  const d = parseDate(input);
  if (!d) return 'never';
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  return s < 60 ? `${Math.round(s)}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}

/** Converts a local datetime-local input value to a UTC ISO-8601 string for API queries. */
export function localInputToUtcIso(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}
