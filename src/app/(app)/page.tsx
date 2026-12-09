'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Area, AreaChart, Bar, BarChart, Brush, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, bucketFor, BreakdownResp, dur, Entities, EpsResp, GeoMapResp, GeoResp, Overview, Page, qs, Resp, SourceHealth, TopDest, TopSources, TrafficResp, TrendsResp, Detection } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useRealtime } from '@/lib/realtime';
import { ago, fmtBytes, fmtNum, Kpi, PageTitle, Panel, RANGES, SEV_COLOR, SeverityBadge, Seg } from '@/components/ui';
import { AX, bucketLabel, ChartTip, Gradient, GRID, PALETTE, pivotSeverity, RankBars, SEV_ORDER, SeverityLegend, Spark } from '@/components/charts';
import WorldMap from '@/components/WorldMap';
import { countryName, flag } from '@/lib/geo';

const EPS_WINDOWS = [{ v: 60, l: '1h' }, { v: 360, l: '6h' }, { v: 1440, l: '24h' }];
const STATUS_COLOR: Record<string, string> = { healthy: '#34d399', stale: '#eab308', silent: '#ef4444', never_seen: '#64748b', disabled: '#475569' };

export default function Dashboard() {
  const router = useRouter();
  const [hours, setHours] = useState(24);
  const [epsMin, setEpsMin] = useState(60);
  const bucket = bucketFor(hours);
  const live = ['alert:new', 'alert:updated', 'incident:new', 'incident:updated'];
  const { stats } = useRealtime();

  const ov = useApi<Overview>(`/analytics/overview${qs({ hours })}`, { refreshMs: 30000, live });
  const resp = useApi<Resp>(`/analytics/response-times${qs({ hours })}`, { refreshMs: 60000 });
  const eps = useApi<EpsResp>(`/analytics/eps${qs({ minutes: epsMin })}`, { refreshMs: 15000 });
  const trends = useApi<TrendsResp>(`/analytics/trends${qs({ hours, bucket })}`, { refreshMs: 30000, live: ['alert:new'] });
  const brk = useApi<BreakdownResp>(`/analytics/event-breakdown${qs({ hours })}`, { refreshMs: 30000 });
  const traffic = useApi<TrafficResp>(`/analytics/traffic${qs({ hours, bucket })}`, { refreshMs: 60000 });
  const src = useApi<TopSources>(`/analytics/top-sources${qs({ hours, limit: 8 })}`, { refreshMs: 60000 });
  const dest = useApi<TopDest>(`/analytics/top-destinations${qs({ hours, limit: 8 })}`, { refreshMs: 60000 });
  const ent = useApi<Entities>(`/analytics/top-entities${qs({ hours, limit: 6 })}`, { refreshMs: 60000 });
  const geo = useApi<GeoResp>(`/analytics/geo${qs({ hours })}`, { refreshMs: 120000 });
  const [mapPoll, setMapPoll] = useState(60000);
  const gmap = useApi<GeoMapResp>(`/analytics/geo-map${qs({ hours, limit: 200 })}`, { refreshMs: mapPoll, live: ['alert:new'] });
  const mapPending = gmap.data?.stats.pending ?? 0;
  useEffect(() => { setMapPoll(mapPending ? 5000 : 60000); }, [mapPending]);
  const health = useApi<SourceHealth>(`/analytics/source-health${qs({ hours })}`, { refreshMs: 30000 });
  const det = useApi<{ data: Detection[] }>(`/analytics/detections${qs({ hours })}`, { refreshMs: 60000, live: ['alert:new'] });
  const open = useApi<Page<Alert>>(`/alerts${qs({ status: 'OPEN', pageSize: 7 })}`, { live });

  const evTrend = useMemo(() => pivotSeverity(trends.data?.events ?? [], bucket), [trends.data, bucket]);
  const alTrend = useMemo(() => pivotSeverity(trends.data?.alerts ?? [], bucket), [trends.data, bucket]);
  const epsData = useMemo(() => (eps.data?.points ?? []).map((p) => ({ ...p, t: bucketLabel(p.bucket, 'minute') })), [eps.data]);
  const trafficData = useMemo(() => (traffic.data?.data ?? []).map((d) => ({ ...d, t: bucketLabel(d.bucket, bucket), mb: Number((d.bytes / 1048576).toFixed(2)) })), [traffic.data, bucket]);

  const o = ov.data;
  const crit = o?.alertsBySeverity['CRITICAL'] || 0;
  const liveEps = stats ? stats.eventsLastMinute / 60 : null;
  const sevPie = (brk.data?.bySeverity ?? []).filter((s) => s.value > 0);
  const tactics = Object.entries((det.data?.data ?? []).reduce<Record<string, number>>((a, d) => { const k = d.mitreTactic || 'Unmapped'; a[k] = (a[k] || 0) + d.alerts; return a; }, {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const radarMax = Math.max(1, ...tactics.map((t) => t.value));
  const drill = (path: string, params: Record<string, string>) => router.push(`${path}${qs(params)}`);

  return (
    <div className="space-y-3">
      <PageTitle title="Security overview" sub="Every figure is queried from PostgreSQL; panels refresh automatically.">
        <Seg value={hours} options={RANGES} onChange={setHours} />
        <button className="btn2" onClick={() => [ov, resp, eps, trends, brk, traffic, src, dest, ent, geo, gmap, health, det, open].forEach((q) => q.reload())}>Refresh</button>
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label="Live EPS" color="#4cc2ff" value={liveEps == null ? (eps.data ? eps.data.points.at(-1)?.eps.toFixed(2) : '—') : liveEps.toFixed(2)} sub={eps.data ? `avg ${eps.data.averageEps} · peak ${eps.data.peakEps}` : ''} spark={<Spark data={epsData} k="eps" />} />
        <Kpi label={`Events (${RANGES.find((r) => r.v === hours)?.l})`} value={fmtNum(o?.events)} onClick={() => router.push('/logs')} spark={<Spark data={evTrend.map((r) => ({ v: SEV_ORDER.reduce((n, s) => n + Number(r[s] || 0), 0) }))} k="v" color="#8b8cf8" />} />
        <Kpi label="Open alerts" value={fmtNum(o ? (o.alertsByStatus['OPEN'] || 0) : null)} sub={`${o?.alertsByStatus['ACKNOWLEDGED'] || 0} acknowledged`} onClick={() => drill('/alerts', { status: 'OPEN' })} />
        <Kpi label="Critical alerts" color={crit ? SEV_COLOR.CRITICAL : undefined} value={o ? crit : '—'} onClick={() => drill('/alerts', { severity: 'CRITICAL' })} sub={`${o?.alertsBySeverity['HIGH'] || 0} high`} />
        <Kpi label="Active incidents" value={o?.openIncidents ?? '—'} onClick={() => router.push('/incidents')} sub={`${o?.overdueIncidents ?? 0} overdue`} color={o?.overdueIncidents ? SEV_COLOR.HIGH : undefined} />
        <Kpi label="MTTA" value={dur(resp.data?.alertMeanTimeToAcknowledgeSeconds ?? null)} sub={`${resp.data?.acknowledgedAlerts ?? 0} acknowledged`} />
        <Kpi label="MTTR" value={dur(resp.data?.incidentMeanTimeToResolveSeconds ?? null)} sub={`${resp.data?.resolvedIncidents ?? 0} resolved`} />
        <Kpi label="SLA compliance" value={resp.data?.slaComplianceRate == null ? '—' : `${Math.round(resp.data.slaComplianceRate * 100)}%`} sub="resolved by due date" />
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title="Events per second" sub="Ingestion rate by arrival time, one point per minute" q={eps} empty={!eps.data || eps.data.totalEvents === 0} emptyText="No events ingested in this period" h={230}
          right={<Seg value={epsMin} options={EPS_WINDOWS} onChange={setEpsMin} />}>
          <ResponsiveContainer><AreaChart data={epsData} margin={{ left: -10, right: 8, top: 4 }}>
            <defs><Gradient id="epsg" color="#4cc2ff" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={36} /><YAxis tick={AX} />
            <Tooltip content={<ChartTip fmtValue={(v, k) => (k === 'eps' ? `${v} EPS` : v.toLocaleString())} />} />
            <Area type="monotone" dataKey="eps" name="EPS" stroke="#4cc2ff" strokeWidth={1.8} fill="url(#epsg)" isAnimationActive={false} />
            <Line type="monotone" dataKey="count" name="events/min" stroke="none" dot={false} activeDot={false} legendType="none" />
          </AreaChart></ResponsiveContainer>
        </Panel>

        <Panel className="xl:col-span-4" title="Event severity" sub="Click a slice to open matching logs" q={brk} empty={sevPie.length === 0} h={230}>
          <div className="flex h-full items-center">
            <div className="h-full w-1/2"><ResponsiveContainer><PieChart><Pie data={sevPie} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="90%" paddingAngle={2} stroke="none" onClick={(d) => drill('/logs', { severity: String(d.name) })} cursor="pointer">
              {sevPie.map((d) => <Cell key={d.name} fill={SEV_COLOR[d.name]} />)}</Pie><Tooltip content={<ChartTip />} /></PieChart></ResponsiveContainer></div>
            <ul className="w-1/2 space-y-1.5 text-xs">{[...SEV_ORDER].reverse().map((s) => { const v = brk.data?.bySeverity.find((x) => x.name === s)?.value ?? 0; return <li key={s}><button className="flex w-full items-center justify-between gap-2 hover:text-white" onClick={() => drill('/logs', { severity: s })}><span className="flex items-center gap-1.5 text-slate-300"><i className="h-2 w-2 rounded-sm" style={{ background: SEV_COLOR[s] }} />{s}</span><b>{fmtNum(v)}</b></button></li>; })}</ul>
          </div>
        </Panel>

        <Panel className="xl:col-span-8" title="Event timeline" sub="Stacked by severity · drag the handles below to zoom" q={trends} empty={evTrend.length === 0} h={270} right={<SeverityLegend />}>
          <ResponsiveContainer><BarChart data={evTrend} margin={{ left: -10, right: 8, top: 4 }}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} /><YAxis tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(76,194,255,.06)' }} />
            {SEV_ORDER.map((s) => <Bar key={s} dataKey={s} stackId="e" fill={SEV_COLOR[s]} isAnimationActive={false} />)}
            <Brush dataKey="t" height={18} stroke="#2a3d6b" fill="#0a1226" travellerWidth={8} />
          </BarChart></ResponsiveContainer>
        </Panel>

        <Panel className="xl:col-span-4" title="Alert trend" sub="New alerts per bucket by severity" q={trends} empty={alTrend.length === 0} emptyText="No alerts in this window" h={270}>
          <ResponsiveContainer><AreaChart data={alTrend} margin={{ left: -10, right: 8, top: 4 }}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} /><YAxis tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip />} />
            {SEV_ORDER.map((s) => <Area key={s} type="monotone" dataKey={s} stackId="a" stroke={SEV_COLOR[s]} fill={SEV_COLOR[s]} fillOpacity={0.55} isAnimationActive={false} />)}
          </AreaChart></ResponsiveContainer>
        </Panel>

        <Panel className="xl:col-span-8" title="Threat origin" q={gmap} empty={false} h={320}
          sub={gmap.data ? (gmap.data.stats.located ? `${gmap.data.stats.located} located IPs · ${gmap.data.stats.coverage != null ? Math.round(gmap.data.stats.coverage * 100) : 0}% of events with a source IP${gmap.data.stats.pending ? ' · resolving more…' : ''}` : gmap.data.stats.privateIps && !gmap.data.stats.publicIps ? 'All source IPs are private/internal addresses, so none can be placed' : 'No public source IPs in this window') : undefined}
          right={<Link href="/threat-map" className="text-[11px] text-accent">Open full map</Link>}>
          <div className="grid h-full gap-2 md:grid-cols-[1fr_190px]">
            <WorldMap compact points={gmap.data?.points ?? []} home={gmap.data?.home} arcs onSelect={(p) => p && drill('/threat-map', { ip: p.ip })} />
            <div className="min-h-0 overflow-hidden"><div className="mb-1 text-[11px] text-slate-500">Top countries</div>
              {(geo.data?.data.length ?? 0) === 0 ? <div className="text-[11px] text-slate-500">No located traffic yet</div> :
                <RankBars rows={(geo.data?.data ?? []).slice(0, 8).map((g) => ({ label: `${flag(g.country)} ${countryName(g.country)}`, value: g.events }))} color="#4cc2ff" fmtValue={fmtNum} />}</div>
          </div>
        </Panel>

        <Panel className="xl:col-span-4" title="Network traffic" sub="Data sent out (MB), connections and blocked connections" q={traffic} empty={trafficData.length === 0} h={320}>
          <ResponsiveContainer><ComposedChart data={trafficData} margin={{ left: -10, right: -10, top: 4 }}>
            <defs><Gradient id="trg" color="#8b8cf8" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} />
            <YAxis yAxisId="l" tick={AX} unit=" MB" /><YAxis yAxisId="r" orientation="right" tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip fmtValue={(v, k) => (k === 'mb' ? `${v} MB` : v.toLocaleString())} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area yAxisId="l" type="monotone" dataKey="mb" name="Data out" stroke="#8b8cf8" fill="url(#trg)" isAnimationActive={false} />
            <Line yAxisId="r" type="monotone" dataKey="connections" name="Connections" stroke="#4cc2ff" dot={false} isAnimationActive={false} />
            <Bar yAxisId="r" dataKey="blocked" name="Blocked" fill="#ef4444" barSize={6} isAnimationActive={false} />
          </ComposedChart></ResponsiveContainer>
        </Panel>

        <Panel className="xl:col-span-4" title="Top source IPs" sub="Click to investigate" q={src} empty={!src.data?.data.length} h={220}>
          <RankBars mono rows={(src.data?.data ?? []).map((s) => ({ label: s.sourceIp || 'unknown', value: s.events }))} onPick={(ip) => drill('/ip-reputation', { ip })} fmtValue={fmtNum} />
        </Panel>
        <Panel className="xl:col-span-4" title="Top destinations" sub="By connection count and data out" q={dest} empty={!dest.data?.ips.length} h={220}>
          <RankBars mono color="#8b8cf8" rows={(dest.data?.ips ?? []).map((d) => ({ label: d.destinationIp, value: d.events, extra: d.bytes ? <span className="text-slate-500">{fmtBytes(d.bytes)}</span> : null }))} onPick={(ip) => drill('/ip-reputation', { ip })} fmtValue={fmtNum} />
        </Panel>
        <Panel className="xl:col-span-4" title="Event types" sub="Click to filter logs" q={brk} empty={!brk.data?.byType.length} h={220}>
          <RankBars color="#34d399" rows={(brk.data?.byType ?? []).slice(0, 8).map((t) => ({ label: t.name, value: t.value }))} onPick={(t) => drill('/logs', { eventType: t })} fmtValue={fmtNum} />
        </Panel>

        <Panel className="xl:col-span-4" title="Detections by rule" sub="Click to filter alerts" q={det} empty={!det.data?.data.length} h={230}>
          <ResponsiveContainer><BarChart data={(det.data?.data ?? []).slice(0, 8).map((d) => ({ rule: d.ruleId, alerts: d.alerts }))} layout="vertical" margin={{ left: 0, right: 12 }}>
            <CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tick={AX} allowDecimals={false} /><YAxis type="category" dataKey="rule" tick={AX} width={118} />
            <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(76,194,255,.06)' }} />
            <Bar dataKey="alerts" name="Alerts" fill="#f97316" radius={[0, 3, 3, 0]} cursor="pointer" onClick={(d: any) => d?.rule && drill('/alerts', { ruleId: d.rule })} isAnimationActive={false} />
          </BarChart></ResponsiveContainer>
        </Panel>
        <Panel className="xl:col-span-4" title="MITRE ATT&CK tactics" sub="Alerts per tactic" q={det} empty={tactics.length === 0} h={230} right={<Link href="/mitre" className="text-[11px] text-accent">Open matrix</Link>}>
          <RankBars color="#f472b6" rows={tactics.map((t) => ({ label: t.name, value: t.value, extra: <i className="inline-block h-1.5 rounded-sm bg-pink-400/60" style={{ width: Math.max(4, (t.value / radarMax) * 36) }} /> }))} />
        </Panel>
        <Panel className="xl:col-span-4" title="Open alerts" q={open} empty={!open.data?.data.length} emptyText="No open alerts" h={230} right={<Link href="/alerts" className="text-[11px] text-accent">View all</Link>}>
          <ul className="h-full space-y-1.5 overflow-auto pr-1">{(open.data?.data ?? []).map((a) => (
            <li key={a.id}><Link href={`/alerts${qs({ id: a.id })}`} className="flex items-start justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-line/50"><div className="min-w-0"><div className="truncate text-[13px]">{a.title}</div><div className="text-[11px] text-slate-500">{ago(a.lastSeenAt)} · {a.ruleId}</div></div><SeverityBadge value={a.severity} /></Link></li>))}</ul>
        </Panel>

        <Panel className="xl:col-span-7" title="Log source health" sub="Status from last-seen time: healthy under 15 min, stale under 6 h, then silent" q={health} empty={!health.data?.data.length} emptyText="No log sources registered yet" h={200} right={<Link href="/sources" className="text-[11px] text-accent">Manage</Link>}>
          <div className="h-full overflow-auto"><table className="w-full"><thead><tr><th className="th">Source</th><th className="th">Type</th><th className="th">Status</th><th className="th">Last seen</th><th className="th text-right">Events/h</th></tr></thead>
            <tbody>{(health.data?.data ?? []).map((s) => <tr key={s.id} className="border-t border-line/50"><td className="td">{s.name}</td><td className="td text-xs text-slate-400">{s.type}</td>
              <td className="td"><span className="flex items-center gap-1.5 text-xs"><i className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[s.status] }} />{s.status.replace('_', ' ')}</span></td><td className="td text-xs text-slate-400">{ago(s.lastSeenAt)}</td><td className="td text-right">{s.eventsPerHour}</td></tr>)}</tbody></table></div>
        </Panel>
        <Panel className="xl:col-span-5" title="Riskiest entities" sub="Failed logins by user · high-severity events by host" q={ent} empty={!ent.data || (!ent.data.users.length && !ent.data.hosts.length)} h={200}>
          <div className="grid h-full grid-cols-2 gap-3">
            <RankBars color="#ef4444" rows={(ent.data?.users ?? []).filter((u) => u.failures > 0).map((u) => ({ label: u.name, value: u.failures }))} onPick={(u) => drill('/logs', { username: u })} />
            <RankBars color="#f97316" rows={(ent.data?.hosts ?? []).filter((h) => h.high > 0).map((h) => ({ label: h.name, value: h.high }))} onPick={(h) => drill('/assets', { q: h })} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
