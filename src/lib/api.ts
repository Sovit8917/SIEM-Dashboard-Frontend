const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export interface User { id: string; email: string; name: string; role: string; permissions: string[] }
export interface Page<T> { data: T[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const AK = 'soc_access', RK = 'soc_refresh', UK = 'soc_user';
const isBrowser = () => typeof window !== 'undefined';

export const tokens = {
  access: () => (isBrowser() ? localStorage.getItem(AK) : null),
  refresh: () => (isBrowser() ? localStorage.getItem(RK) : null),
  set: (a: string, r: string) => { localStorage.setItem(AK, a); localStorage.setItem(RK, r); },
  clear: () => { localStorage.removeItem(AK); localStorage.removeItem(RK); localStorage.removeItem(UK); },
};
export const storedUser = (): User | null => {
  if (!isBrowser()) return null;
  try { return JSON.parse(localStorage.getItem(UK) || 'null'); } catch { return null; }
};
export const storeUser = (u: User) => localStorage.setItem(UK, JSON.stringify(u));

async function raw(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body) headers['Content-Type'] = 'application/json';
  if (auth && tokens.access()) headers.Authorization = `Bearer ${tokens.access()}`;
  return fetch(`${BASE}${path}`, { ...init, headers });
}

let refreshing: Promise<boolean> | null = null;
function tryRefresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      const rt = tokens.refresh();
      if (!rt) return false;
      try {
        const res = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) }, false);
        if (!res.ok) return false;
        const j = await res.json();
        tokens.set(j.accessToken, j.refreshToken);
        return true;
      } catch { return false; }
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await raw(path, init);
  if (res.status === 401 && (await tryRefresh())) res = await raw(path, init);
  if (res.status === 401) {
    tokens.clear();
    if (isBrowser() && !location.pathname.startsWith('/login')) location.href = '/login';
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j?.error?.message || msg;
      if (j?.error?.details?.length) msg += ': ' + j.error.details.map((d: { path: string; message: string }) => `${d.path} ${d.message}`).join('; ');
    } catch {}
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function login(email: string, password: string): Promise<User> {
  const res = await raw('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, j?.error?.message || 'Login failed');
  tokens.set(j.accessToken, j.refreshToken);
  storeUser(j.user);
  return j.user;
}

export async function logout() {
  const rt = tokens.refresh();
  try { if (rt) await raw('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) }, false); } catch {}
  tokens.clear();
}

export const qs = (p: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== '') s.set(k, String(v)); });
  const r = s.toString();
  return r ? `?${r}` : '';
};

export const SEVERITIES = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const ALERT_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'FALSE_POSITIVE'] as const;
export const INCIDENT_STATUSES = ['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'CLOSED'] as const;
export const EVENT_TYPES = ['authentication', 'network_connection', 'firewall', 'web_request', 'dns', 'process', 'malware_detected', 'privilege_escalation', 'data_transfer', 'other'] as const;

export interface UserRef { id: string; name: string; email: string; role: string }
export interface Alert {
  id: string; ruleId: string; title: string; description: string; severity: string; status: string;
  sourceIp: string | null; hostname: string | null; username: string | null;
  mitreTactic: string | null; mitreTechnique: string | null; incidentId: string | null;
  firstSeenAt: string; lastSeenAt: string; createdAt: string;
  assignee: UserRef | null; _count?: { events: number }; events?: LogEvent[]; analyses?: AiAnalysis[];
}
export interface LogEvent {
  id: string; timestamp: string; eventType: string; severity: string; sourceIp: string | null;
  destinationIp: string | null; destinationPort: number | null; username: string | null; hostname: string | null;
  action: string | null; outcome: string | null; message: string; metadata: unknown;
}
export interface Incident {
  id: string; number: number; title: string; description: string; severity: string; status: string;
  dueAt: string; resolution: string | null; createdAt: string; assignee: UserRef | null; createdBy?: UserRef;
  _count?: { alerts: number }; alerts?: Alert[];
  timeline?: { id: string; type: string; message: string; createdAt: string; author: UserRef }[];
}

export const API_ORIGIN = BASE.replace(/\/api\/v\d+\/?$/, '').replace(/\/$/, '');
export interface Indicator {
  id: string; type: string; value: string; severity: string; confidence: number; source: string;
  description: string | null; tags: string[]; isActive: boolean; expiresAt: string | null; createdAt: string; updatedAt: string;
}
export const INDICATOR_TYPES = ['IP', 'DOMAIN', 'URL', 'FILE_HASH', 'EMAIL'] as const;
export interface IpReputationResult {
  ip: string; scope: string; score: number; verdict: string; providerStatus: string;
  external: { provider: string; score: number; countryCode: string | null; isp: string | null; domain: string | null; usageType: string | null; totalReports: number; lastReportedAt: string | null } | null;
  indicators: Indicator[];
  localActivity: { events7d: number; failedLogins7d: number; openAlerts: number };
  checkedAt: string;
}
export interface AiResult {
  summary: string; threatType: string; riskScore: number; severity: string; falsePositiveLikelihood: string;
  mitreTechniques: { id: string; name: string }[]; indicators: string[]; recommendedActions: string[];
}
export interface AiAnalysis { id: string; alertId: string | null; incidentId: string | null; model: string; result: AiResult; createdAt: string }

// ---- Analytics response types (see backend src/modules/analytics) ----
export interface Overview { windowHours: number; events: number; alertsBySeverity: Record<string, number>; alertsByStatus: Record<string, number>; openIncidents: number; overdueIncidents: number }
export interface EpsResp {
  minutes: number; points: { bucket: string; count: number; eps: number; peakSecondEps?: number; activeSeconds?: number; partial?: boolean }[];
  totalEvents: number; averageEps: number; peakEps: number; peakAt: string | null;
  observedSeconds?: number; peakSecondEps?: number; peakSecondAt?: string | null;
  percentiles?: { p50: number | null; p95: number | null; p99: number | null; basis: string }; activeMinutes?: number;
  current?: { eps10s: number; eps60s: number; events10s: number; events60s: number };
  ingestLagSeconds?: { median: number | null; p95: number | null; max: number | null; samples: number; windowMinutes: number };
  bySource?: { sourceId: string | null; name: string; events: number; eps: number; share: number }[];
  byType?: { name: string; events: number; eps: number }[];
}
export interface SevRow { bucket: string; severity: string; count: number }
export interface TrendsResp { bucket: 'hour' | 'day'; events: SevRow[]; alerts: SevRow[] }
export interface BreakdownResp { bySeverity: { name: string; value: number }[]; byType: { name: string; value: number }[]; byOutcome: { name: string; value: number }[] }
export interface TrafficResp { bucket: 'hour' | 'day'; data: { bucket: string; bytes: number; connections: number; blocked: number }[] }
export interface TopSources { data: { sourceIp: string | null; events: number }[] }
export interface TopDest { ips: { destinationIp: string; events: number; bytes: number }[]; ports: { port: number; events: number }[] }
export interface Entities { users: { name: string; events: number; failures: number }[]; hosts: { name: string; events: number; high: number }[] }
export interface CountryRow { country: string; events: number; ips: number; alerts: number; failedLogins?: number; highSeverity?: number; blocked?: number; bytes?: number }
export interface GeoResp { direction?: 'source' | 'destination'; data: CountryRow[]; locatedEvents: number; totalEventsWithIp: number; unplacedEvents?: number; distinctIps?: number; coverage: number | null }
export interface SourceHealth { data: { id: string; name: string; type: string; isActive: boolean; lastSeenAt: string | null; status: string; events: number; eventsPerHour: number }[] }
export interface Detection { ruleId: string; mitreTactic: string | null; mitreTechnique: string | null; alerts: number }
export interface Resp { alertMeanTimeToAcknowledgeSeconds: number | null; acknowledgedAlerts: number; incidentMeanTimeToResolveSeconds: number | null; resolvedIncidents: number; slaComplianceRate: number | null }
export interface MitreRow { tactic: string | null; technique: string | null; ruleId: string; alerts: number; lastSeenAt: string | null; worstSeverity: string }
export const dur = (s: number | null) => (s == null ? '—' : s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${(s / 60).toFixed(1)}m` : s < 86400 ? `${(s / 3600).toFixed(1)}h` : `${(s / 86400).toFixed(1)}d`);
export const bucketFor = (hours: number): 'hour' | 'day' => (hours > 72 ? 'day' : 'hour');

// ---- Geolocation + coverage (see backend src/modules/geo and analytics/geo-map) ----
export interface GeoPoint {
  ip: string; latitude: number; longitude: number; city: string | null; region: string | null; country: string | null; countryCode: string | null;
  asn: string | null; org: string | null; events: number; failedLogins: number; highSeverity: number; alerts: number; worstSeverity: string;
  lastSeen: string; locatedAt: string;
}
export interface GeoMapResp {
  windowHours: number; enabled: boolean; provider: string | null; home: { lat: number; lon: number; label: string } | null; points: GeoPoint[];
  stats: { distinctSourceIps: number; shownIps: number; publicIps: number; privateIps: number; located: number; pending: number; unplaceable: number; locatedEvents: number; totalEventsWithIp: number; coverage: number | null };
}
export interface IpLocationResp {
  ip: string; scope: 'public' | 'reserved'; enabled: boolean;
  location: { ip: string; latitude: number; longitude: number; countryCode: string | null; country: string | null; region: string | null; city: string | null; asn: string | null; org: string | null; timezone: string | null; provider: string; checkedAt: string } | null;
}
export interface CoverageRow { ruleId: string; title: string; tactic: string; technique: string; trigger: string; alerts: number; lastSeenAt: string | null }
export const placeLabel = (p: { city: string | null; region: string | null; country: string | null; countryCode?: string | null }) =>
  [p.city, p.region && p.region !== p.city ? p.region : null, p.country ?? p.countryCode].filter(Boolean).join(', ') || 'Unknown location';

/** Client-side mirror of the server's reserved-range check, only used to avoid pointless lookups. */
export function isPrivateIp(ip: string): boolean {
  const v = ip.trim().toLowerCase();
  if (v.includes(':')) return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('2001:db8');
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0);
}

// ---- Flows, destinations and system health (see backend analytics/geo-flows and modules/system) ----
export interface FlowEnd { ip: string; latitude: number; longitude: number; city: string | null; country: string | null; countryCode: string | null; isHome: boolean }
export interface GeoFlow { src: FlowEnd; dst: FlowEnd; direction: 'inbound' | 'outbound' | 'external'; events: number; bytes: number; blocked: number; highSeverity: number; worstSeverity: string; topPort: number | null; lastSeen: string }
export interface DestPoint {
  ip: string; latitude: number; longitude: number; city: string | null; region: string | null; country: string | null; countryCode: string | null; asn: string | null; org: string | null;
  events: number; bytes: number; blocked: number; highSeverity: number; uniqueSources: number; worstSeverity: string; topPort: number | null; lastSeen: string;
}
export interface GeoFlowsResp {
  windowHours: number; enabled: boolean; provider: string | null; home: { lat: number; lon: number; label: string } | null; flows: GeoFlow[]; destinations: DestPoint[];
  stats: { pairs: number; drawn: number; internalPairs: number; unplacedPairs: number; destinationsLocated: number; pending: number; unplaceable: number };
}
export type CheckStatus = 'ok' | 'warn' | 'fail' | 'unknown';
export interface HealthCheck { id: string; name: string; status: CheckStatus; detail: string; value?: number | string | null }
export interface SystemHealth {
  at: string; status: 'healthy' | 'degraded' | 'unhealthy'; note: string; checks: HealthCheck[];
  process: { uptimeSeconds: number; startedAt: string; cpuPercent: number; cpuCount: number; loadAverage: number[]; memory: { rssBytes: number; heapUsedBytes: number; heapLimitBytes: number; systemTotalBytes: number; systemFreeBytes: number }; eventLoop: { meanMs: number; p99Ms: number; maxMs: number } };
  api: { windowSeconds: number; requests: number; requestsPerMinute: number; serverErrors: number; clientErrors: number; errorRate: number | null; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null; totalSinceStart: number; serverErrorsSinceStart: number };
  database: { reachable: boolean; latencyMs: number | null; sizeBytes: number | null; connections: { active: number; idle: number; total: number; max: number | null } | null; tables: { name: string; rows: number; bytes: number }[]; events: { oldest: string | null; newest: string | null }; migrations: { applied: number; pending: number; failed: number; latest: string | null } | null };
  pipeline: {
    eventsLastMinute: number | null; eventsLast5Minutes: number | null; epsLastMinute: number | null; lastEventReceivedAt: string | null;
    ingest: { batches: number; events: number; failedBatches: number; avgBatchMs: number | null; p95BatchMs: number | null; lastBatchAt: string | null; lastBatchMs: number | null };
    detection: { runs: number; failures: number; alertsRaised: number; avgMs: number | null; p95Ms: number | null; lastRunAt: string | null; lastMs: number | null; lastFailureAt: string | null; lastError: string | null };
    sources: { total: number; active: number; healthy: number; stale: number; silent: number; neverSeen: number; disabled: number };
  };
  realtime: { connectedClients: number };
  integrations: {
    geoip: { enabled: boolean; providers: string | null; cachedLocations: number | null; lookupsOk: number; lookupsFailed: number; lastSuccessAt: string | null; lastFailureAt: string | null; lastError: string | null };
    abuseipdb: { configured: boolean }; ai: { configured: boolean; autoAnalyze: boolean };
  };
}
export interface SystemSample { t: number; cpuPercent: number; rssBytes: number; heapUsedBytes: number; heapPercent: number; loopMeanMs: number; loopP99Ms: number; loopMaxMs: number; dbLatencyMs: number | null; wsClients: number; eps: number; requestsPerMinute: number }
export interface SystemHistory { intervalSeconds: number; retainedSamples: number; maxSamples: number; startedAt: string; data: SystemSample[] }
