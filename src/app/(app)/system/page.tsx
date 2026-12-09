'use client';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckStatus, HealthCheck, SystemHealth, SystemHistory, SystemSample } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useRealtime } from '@/lib/realtime';
import { formatTime } from '@/lib/time';
import { ago, fmt, fmtBytes, fmtNum, Kpi, PageTitle, Panel } from '@/components/ui';
import { AX, ChartTip, Gradient, GRID, RankBars } from '@/components/charts';

const COLOR: Record<CheckStatus, string> = { ok: '#34d399', warn: '#eab308', fail: '#ef4444', unknown: '#64748b' };
const STATUS_TEXT = { healthy: 'All systems operational', degraded: 'Degraded: attention needed', unhealthy: 'Unhealthy: action required' } as const;
const STATUS_COLOR = { healthy: '#34d399', degraded: '#eab308', unhealthy: '#ef4444' } as const;
const uptime = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`; };
const ms = (n: number | null | undefined) => (n == null ? '—' : `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`);
const clock = (t: number) => formatTime(t);

export default function SystemPage() {
  const { subscribe, state } = useRealtime();
  const h = useApi<SystemHealth>('/system/health', { refreshMs: 10000 });
  const hist = useApi<SystemHistory>('/system/history', { refreshMs: 60000 });
  const [live, setLive] = useState<SystemSample[]>([]);

  // New samples arrive over the websocket every 10 s; keep the last hour and merge with the server history.
  useEffect(() => subscribe('system:sample', (s: SystemSample) => setLive((cur) => [...cur.slice(-359), s])), [subscribe]);
  const series = useMemo(() => {
    const m = new Map<number, SystemSample>();
    for (const s of hist.data?.data ?? []) m.set(s.t, s);
    for (const s of live) m.set(s.t, s);
    return [...m.values()].sort((a, b) => a.t - b.t).slice(-360).map((s) => ({ ...s, time: clock(s.t), rssMb: Math.round(s.rssBytes / 1048576), heapMb: Math.round(s.heapUsedBytes / 1048576) }));
  }, [hist.data, live]);

  const d = h.data;
  const p = d?.process;
  const failing = d?.checks.filter((c) => c.status === 'fail' || c.status === 'warn') ?? [];

  return (
    <div className="space-y-3">
      <PageTitle title="System health" sub="Live status of the API process, PostgreSQL, ingestion pipeline, detection engine and integrations.">
        <span className="text-[11px] text-slate-500">{d ? `Updated ${ago(d.at)}` : ''}</span>
        <button className="btn2" onClick={() => { h.reload(); hist.reload(); }}>Refresh</button>
      </PageTitle>

      {h.error && !d && <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">Health data is unavailable: {h.error}. If the API itself is down, this page cannot report on it.</div>}

      {d && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3" style={{ borderColor: `${STATUS_COLOR[d.status]}66`, background: `${STATUS_COLOR[d.status]}14` }}>
          <div className="flex items-center gap-3">
            <span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: STATUS_COLOR[d.status] }} /><span className="relative inline-flex h-3 w-3 rounded-full" style={{ background: STATUS_COLOR[d.status] }} /></span>
            <div><div className="text-sm font-semibold text-slate-50">{STATUS_TEXT[d.status]}</div>
              <div className="text-[11px] text-slate-400">{failing.length ? failing.map((c) => c.name).join(' · ') : `${d.checks.filter((c) => c.status === 'ok').length} of ${d.checks.length} checks passing`}</div></div>
          </div>
          <div className="text-[11px] text-slate-400">Realtime channel: <b className={state === 'connected' ? 'text-emerald-300' : 'text-yellow-300'}>{state}</b></div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="API uptime" value={p ? uptime(p.uptimeSeconds) : '—'} sub={p ? `since ${fmt(p.startedAt)}` : ''} />
        <Kpi label="API CPU" color="#4cc2ff" value={p ? `${p.cpuPercent}%` : '—'} sub={p ? `${p.cpuCount} cores · load ${p.loadAverage[0]}` : ''} />
        <Kpi label="Heap used" value={p ? fmtBytes(p.memory.heapUsedBytes) : '—'} sub={p ? `${Math.round((p.memory.heapUsedBytes / p.memory.heapLimitBytes) * 100)}% of ${fmtBytes(p.memory.heapLimitBytes)} limit` : ''} />
        <Kpi label="Event loop p99" value={ms(p?.eventLoop.p99Ms)} sub={p ? `max ${ms(p.eventLoop.maxMs)}` : ''} />
        <Kpi label="Database latency" color="#34d399" value={ms(d?.database.latencyMs)} sub={d?.database.connections ? `${d.database.connections.total}${d.database.connections.max ? ` / ${d.database.connections.max}` : ''} connections` : ''} />
        <Kpi label="API p95" value={ms(d?.api.p95Ms)} sub={d ? `${d.api.requestsPerMinute} req/min · ${d.api.serverErrors} errors` : ''} />
      </div>

      <section aria-label="Health checks" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {(d?.checks ?? []).map((c) => <CheckCard key={c.id} c={c} />)}
        {!d && Array.from({ length: 10 }, (_, i) => <div key={i} className="skeleton h-[74px] rounded-xl" />)}
      </section>

      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="CPU and event-loop delay" sub={`One sample every ${hist.data?.intervalSeconds ?? 10} s, in-memory since API start`} q={hist} empty={series.length < 2} emptyText="Collecting samples…" h={210}>
          <ResponsiveContainer><ComposedChart data={series} margin={{ left: -10, right: -10 }}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="time" tick={AX} minTickGap={50} /><YAxis yAxisId="l" tick={AX} unit="%" /><YAxis yAxisId="r" orientation="right" tick={AX} unit="ms" />
            <Tooltip content={<ChartTip fmtValue={(v, k) => (k === 'cpuPercent' ? `${v}%` : `${v} ms`)} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Line yAxisId="l" dataKey="cpuPercent" name="CPU" stroke="#4cc2ff" dot={false} strokeWidth={1.6} isAnimationActive={false} />
            <Line yAxisId="r" dataKey="loopP99Ms" name="Event loop p99" stroke="#f59e0b" dot={false} strokeWidth={1.4} isAnimationActive={false} /></ComposedChart></ResponsiveContainer>
        </Panel>
        <Panel title="Memory" sub="Resident set and V8 heap, MB" q={hist} empty={series.length < 2} emptyText="Collecting samples…" h={210}>
          <ResponsiveContainer><ComposedChart data={series} margin={{ left: -10, right: -10 }}><defs><Gradient id="mem" color="#8b8cf8" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="time" tick={AX} minTickGap={50} /><YAxis tick={AX} unit=" MB" />
            <Tooltip content={<ChartTip fmtValue={(v) => `${v} MB`} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area dataKey="rssMb" name="RSS" stroke="#8b8cf8" fill="url(#mem)" strokeWidth={1.5} isAnimationActive={false} />
            <Line dataKey="heapMb" name="Heap used" stroke="#34d399" dot={false} strokeWidth={1.4} isAnimationActive={false} /></ComposedChart></ResponsiveContainer>
        </Panel>
        <Panel title="Database round-trip" sub="SELECT 1 latency, ms" q={hist} empty={series.length < 2} emptyText="Collecting samples…" h={210}>
          <ResponsiveContainer><AreaChart data={series} margin={{ left: -10, right: -10 }}><defs><Gradient id="dbl" color="#34d399" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="time" tick={AX} minTickGap={50} /><YAxis tick={AX} unit=" ms" />
            <Tooltip content={<ChartTip fmtValue={(v) => `${v} ms`} />} />
            <Area dataKey="dbLatencyMs" name="Latency" stroke="#34d399" fill="url(#dbl)" strokeWidth={1.5} isAnimationActive={false} connectNulls={false} /></AreaChart></ResponsiveContainer>
        </Panel>
        <Panel title="Throughput and clients" sub="Ingestion EPS, API requests per minute, websocket clients" q={hist} empty={series.length < 2} emptyText="Collecting samples…" h={210}>
          <ResponsiveContainer><ComposedChart data={series} margin={{ left: -10, right: -10 }}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="time" tick={AX} minTickGap={50} /><YAxis yAxisId="l" tick={AX} /><YAxis yAxisId="r" orientation="right" tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Line yAxisId="l" dataKey="eps" name="Ingest EPS" stroke="#4cc2ff" dot={false} strokeWidth={1.6} isAnimationActive={false} />
            <Line yAxisId="l" dataKey="requestsPerMinute" name="API req/min" stroke="#f472b6" dot={false} strokeWidth={1.3} isAnimationActive={false} />
            <Line yAxisId="r" dataKey="wsClients" name="Websocket clients" stroke="#a3e635" dot={false} strokeWidth={1.3} isAnimationActive={false} /></ComposedChart></ResponsiveContainer>
        </Panel>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title="Ingestion pipeline" sub="Counters since this API process started" h="auto" q={h}>
          {d && <dl className="divide-y divide-line/50 text-xs">
            <R k="Events last minute" v={fmtNum(d.pipeline.eventsLastMinute)} />
            <R k="Events last 5 minutes" v={fmtNum(d.pipeline.eventsLast5Minutes)} />
            <R k="Last event received" v={ago(d.pipeline.lastEventReceivedAt)} />
            <R k="Ingest batches handled" v={d.pipeline.ingest.batches.toLocaleString()} />
            <R k="Events ingested" v={d.pipeline.ingest.events.toLocaleString()} />
            <R k="Batch time avg / p95" v={`${ms(d.pipeline.ingest.avgBatchMs)} / ${ms(d.pipeline.ingest.p95BatchMs)}`} />
            <R k="Detection runs" v={`${d.pipeline.detection.runs.toLocaleString()} (${d.pipeline.detection.failures} failed)`} />
            <R k="Detection time avg / p95" v={`${ms(d.pipeline.detection.avgMs)} / ${ms(d.pipeline.detection.p95Ms)}`} />
            <R k="Alerts raised" v={d.pipeline.detection.alertsRaised.toLocaleString()} />
            {d.pipeline.detection.lastError && <R k="Last detection error" v={<span className="text-red-300">{d.pipeline.detection.lastError}</span>} />}
          </dl>}
        </Panel>
        <Panel title="Log sources" sub="Active sources by last-seen age" h="auto" q={h}>
          {d && (d.pipeline.sources.total === 0 ? <div className="py-8 text-center text-xs text-slate-500">No log sources registered</div> :
            <div className="space-y-3">
              <div className="flex h-3 overflow-hidden rounded-full bg-line/50" role="img" aria-label="Source status distribution">
                {([['healthy', '#34d399'], ['stale', '#eab308'], ['silent', '#ef4444'], ['neverSeen', '#64748b']] as const).map(([k, c]) => <span key={k} style={{ width: `${(d.pipeline.sources[k] / Math.max(1, d.pipeline.sources.active)) * 100}%`, background: c }} />)}
              </div>
              <dl className="divide-y divide-line/50 text-xs">
                <R k="Healthy (seen < 15 min)" v={d.pipeline.sources.healthy} /><R k="Stale (< 6 h)" v={d.pipeline.sources.stale} /><R k="Silent (≥ 6 h)" v={d.pipeline.sources.silent} />
                <R k="Never seen" v={d.pipeline.sources.neverSeen} /><R k="Disabled" v={d.pipeline.sources.disabled} />
              </dl>
            </div>)}
        </Panel>
        <Panel title="Integrations" h="auto" q={h}>
          {d && <dl className="divide-y divide-line/50 text-xs">
            <R k="IP geolocation" v={d.integrations.geoip.enabled ? <Pill ok>{d.integrations.geoip.providers}</Pill> : <Pill>disabled</Pill>} />
            <R k="Cached locations" v={fmtNum(d.integrations.geoip.cachedLocations)} />
            <R k="Lookups ok / failed" v={`${d.integrations.geoip.lookupsOk} / ${d.integrations.geoip.lookupsFailed}`} />
            {d.integrations.geoip.lastError && <R k="Last geo error" v={<span className="text-yellow-300">{d.integrations.geoip.lastError}</span>} />}
            <R k="AbuseIPDB" v={d.integrations.abuseipdb.configured ? <Pill ok>configured</Pill> : <Pill>not configured</Pill>} />
            <R k="Gemini AI" v={d.integrations.ai.configured ? <Pill ok>{d.integrations.ai.autoAnalyze ? 'auto-analyze on' : 'configured'}</Pill> : <Pill>not configured</Pill>} />
            <R k="Websocket clients" v={d.realtime.connectedClients} />
          </dl>}
        </Panel>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title="Database" h="auto" q={h}>
          {d && <dl className="divide-y divide-line/50 text-xs">
            <R k="Reachable" v={d.database.reachable ? <Pill ok>yes</Pill> : <span className="text-red-300">no</span>} />
            <R k="Database size" v={fmtBytes(d.database.sizeBytes)} />
            <R k="Connections (active / idle / max)" v={d.database.connections ? `${d.database.connections.active} / ${d.database.connections.idle} / ${d.database.connections.max ?? '—'}` : '—'} />
            <R k="Oldest event" v={fmt(d.database.events.oldest)} />
            <R k="Newest event" v={fmt(d.database.events.newest)} />
            <R k="Migrations applied" v={d.database.migrations ? `${d.database.migrations.applied}${d.database.migrations.pending ? ` (${d.database.migrations.pending} unfinished)` : ''}` : '—'} />
            <R k="Latest migration" v={<span className="font-mono text-[11px]">{d.database.migrations?.latest ?? '—'}</span>} />
          </dl>}
        </Panel>
        <Panel className="xl:col-span-2" title="Largest tables" sub="On-disk size including indexes; row counts are PostgreSQL estimates" q={h} empty={!d?.database.tables.length} h={250}>
          <RankBars color="#8b8cf8" fmtValue={fmtBytes} rows={(d?.database.tables ?? []).map((t) => ({ label: t.name, value: t.bytes, extra: <span className="text-slate-500">~{fmtNum(Math.max(0, Math.round(t.rows)))} rows</span> }))} />
        </Panel>
      </div>
      {d && <p className="text-[11px] text-slate-500">{d.note}</p>}
    </div>
  );
}

function CheckCard({ c }: { c: HealthCheck }) {
  return (
    <div className="card !p-3" style={{ borderColor: c.status === 'ok' || c.status === 'unknown' ? undefined : `${COLOR[c.status]}66` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-medium text-slate-100">{c.name}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-[10px] uppercase tracking-wide" style={{ color: COLOR[c.status] }}><i className="h-2 w-2 rounded-full" style={{ background: COLOR[c.status] }} />{c.status === 'unknown' ? 'n/a' : c.status}</span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-slate-400">{c.detail}</p>
    </div>
  );
}
const R = ({ k, v }: { k: string; v: ReactNode }) => <div className="flex items-start justify-between gap-3 py-1.5"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-100">{v}</dd></div>;
const Pill = ({ children, ok }: { children: ReactNode; ok?: boolean }) => <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] ${ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-line text-slate-400'}`}>{children}</span>;
