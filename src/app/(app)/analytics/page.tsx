'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bucketFor, BreakdownResp, Detection, dur, Entities, Overview, qs, Resp, TopDest, TrafficResp, TrendsResp } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtBytes, fmtNum, Kpi, PageTitle, Panel, SEV_COLOR, Seg } from '@/components/ui';
import EpsPanel from '@/components/EpsPanel';
import GeoTab from '@/components/GeoTab';
import { AX, bucketLabel, ChartTip, Gradient, GRID, PALETTE, pivotSeverity, RankBars, SEV_ORDER, SeverityLegend } from '@/components/charts';

const R = [{ v: 24, l: '24h' }, { v: 72, l: '3d' }, { v: 168, l: '7d' }, { v: 720, l: '30d' }, { v: 2160, l: '90d' }];

export default function AnalyticsPage() {
  const router = useRouter();
  const [hours, setHours] = useState(168);
  const [tab, setTab] = useState<'security' | 'ingestion' | 'geography'>('security');
  const bucket = bucketFor(hours);
  const ov = useApi<Overview>(`/analytics/overview${qs({ hours })}`);
  const rt = useApi<Resp>(`/analytics/response-times${qs({ hours })}`);
  const tr = useApi<TrendsResp>(`/analytics/trends${qs({ hours, bucket })}`);
  const brk = useApi<BreakdownResp>(`/analytics/event-breakdown${qs({ hours })}`);
  const traffic = useApi<TrafficResp>(`/analytics/traffic${qs({ hours, bucket })}`);
  const det = useApi<{ data: Detection[] }>(`/analytics/detections${qs({ hours })}`);
  const dest = useApi<TopDest>(`/analytics/top-destinations${qs({ hours, limit: 10 })}`);
  const ent = useApi<Entities>(`/analytics/top-entities${qs({ hours, limit: 10 })}`);

  const ev = useMemo(() => pivotSeverity(tr.data?.events ?? [], bucket), [tr.data, bucket]);
  const al = useMemo(() => pivotSeverity(tr.data?.alerts ?? [], bucket), [tr.data, bucket]);
  const combined = useMemo(() => ev.map((r) => { const a = al.find((x) => x.ts === r.ts); return { t: r.t, events: SEV_ORDER.reduce((n, s) => n + Number(r[s] || 0), 0), alerts: a ? SEV_ORDER.reduce((n, s) => n + Number(a[s] || 0), 0) : 0 }; }), [ev, al]);
  const traf = useMemo(() => (traffic.data?.data ?? []).map((d) => ({ ...d, t: bucketLabel(d.bucket, bucket), mb: Number((d.bytes / 1048576).toFixed(2)) })), [traffic.data, bucket]);
  const status = Object.entries(ov.data?.alertsByStatus ?? {}).map(([name, value]) => ({ name: name.replace('_', ' '), value }));
  const alertSev = SEV_ORDER.map((s) => ({ name: s, value: ov.data?.alertsBySeverity[s] || 0 })).filter((d) => d.value);
  const rules = det.data?.data ?? [];
  const radar = Object.entries(rules.reduce<Record<string, number>>((a, d) => { const k = d.mitreTactic || 'Unmapped'; a[k] = (a[k] || 0) + d.alerts; return a; }, {})).map(([tactic, alerts]) => ({ tactic, alerts }));
  const totalEvents = ov.data?.events ?? 0;
  const fpRate = ov.data ? (ov.data.alertsByStatus['FALSE_POSITIVE'] || 0) / Math.max(1, Object.values(ov.data.alertsByStatus).reduce((a, b) => a + b, 0)) : null;

  return (
    <div className="space-y-3">
      <PageTitle title="Advanced analytics" sub="Detection quality, response performance, ingestion rate, traffic and geography.">
        <Seg value={tab} options={[{ v: 'security', l: 'Security' }, { v: 'ingestion', l: 'Ingestion & EPS' }, { v: 'geography', l: 'Geography' }]} onChange={setTab} />
        {tab !== 'ingestion' && <Seg value={hours} options={R} onChange={setHours} />}
      </PageTitle>
      {tab === 'ingestion' ? <EpsPanel /> : tab === 'geography' ? <GeoTab hours={hours} /> : (<>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Events" value={fmtNum(ov.data?.events)} />
        <Kpi label="Alert-to-event ratio" value={ov.data && totalEvents ? `${((Object.values(ov.data.alertsBySeverity).reduce((a, b) => a + b, 0) / totalEvents) * 100).toFixed(2)}%` : '—'} sub="share of events that became alerts" />
        <Kpi label="False-positive rate" value={fpRate == null ? '—' : `${Math.round(fpRate * 100)}%`} sub="of alerts in window" />
        <Kpi label="MTTA" value={dur(rt.data?.alertMeanTimeToAcknowledgeSeconds ?? null)} sub={`${rt.data?.acknowledgedAlerts ?? 0} acknowledged`} />
        <Kpi label="MTTR" value={dur(rt.data?.incidentMeanTimeToResolveSeconds ?? null)} sub={`${rt.data?.resolvedIncidents ?? 0} resolved`} />
        <Kpi label="SLA compliance" value={rt.data?.slaComplianceRate == null ? '—' : `${Math.round(rt.data.slaComplianceRate * 100)}%`} sub={`${ov.data?.overdueIncidents ?? 0} overdue now`} />
      </div>
      <div className="grid gap-3 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="Event and alert volume" sub="Alerts use the right axis" q={tr} empty={combined.length === 0} h={260}>
          <ResponsiveContainer><ComposedChart data={combined} margin={{ left: -10, right: -10 }}><defs><Gradient id="av" color="#4cc2ff" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} /><YAxis yAxisId="l" tick={AX} /><YAxis yAxisId="r" orientation="right" tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area yAxisId="l" dataKey="events" name="Events" type="monotone" stroke="#4cc2ff" fill="url(#av)" isAnimationActive={false} />
            <Line yAxisId="r" dataKey="alerts" name="Alerts" type="monotone" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} /></ComposedChart></ResponsiveContainer>
        </Panel>
        <Panel title="Alerts by severity" sub="Click a slice to open the alert queue" q={ov} empty={alertSev.length === 0} emptyText="No alerts" h={260}>
          <ResponsiveContainer><PieChart><Pie data={alertSev} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="85%" paddingAngle={2} stroke="none" cursor="pointer" onClick={(d) => router.push(`/alerts${qs({ severity: String(d.name) })}`)} label={(p) => `${p.name} ${p.value}`}>
            {alertSev.map((d) => <Cell key={d.name} fill={SEV_COLOR[d.name]} />)}</Pie><Tooltip content={<ChartTip />} /></PieChart></ResponsiveContainer>
        </Panel>
        <Panel className="xl:col-span-2" title="Alerts per bucket by severity" q={tr} empty={al.length === 0} emptyText="No alerts in this window" h={240} right={<SeverityLegend />}>
          <ResponsiveContainer><BarChart data={al} margin={{ left: -10 }}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} /><YAxis tick={AX} allowDecimals={false} /><Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(76,194,255,.06)' }} />
            {SEV_ORDER.map((s) => <Bar key={s} dataKey={s} stackId="a" fill={SEV_COLOR[s]} isAnimationActive={false} />)}</BarChart></ResponsiveContainer>
        </Panel>
        <Panel title="Alerts by status" q={ov} empty={status.length === 0} emptyText="No alerts" h={240}>
          <ResponsiveContainer><BarChart data={status} margin={{ left: -10 }}><CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="name" tick={AX} /><YAxis tick={AX} allowDecimals={false} /><Tooltip content={<ChartTip />} />
            <Bar dataKey="value" name="Alerts" radius={[3, 3, 0, 0]} isAnimationActive={false}>{status.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Bar></BarChart></ResponsiveContainer>
        </Panel>
        <Panel className="xl:col-span-2" title="Network traffic" sub="Data sent out vs connections" q={traffic} empty={traf.length === 0} h={240}>
          <ResponsiveContainer><ComposedChart data={traf} margin={{ left: -10, right: -10 }}><defs><Gradient id="tg" color="#8b8cf8" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={30} /><YAxis yAxisId="l" tick={AX} unit=" MB" /><YAxis yAxisId="r" orientation="right" tick={AX} allowDecimals={false} />
            <Tooltip content={<ChartTip fmtValue={(v, k) => (k === 'mb' ? `${v} MB` : v.toLocaleString())} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area yAxisId="l" dataKey="mb" name="Data out" type="monotone" stroke="#8b8cf8" fill="url(#tg)" isAnimationActive={false} />
            <Line yAxisId="r" dataKey="connections" name="Connections" stroke="#4cc2ff" dot={false} isAnimationActive={false} />
            <Line yAxisId="r" dataKey="blocked" name="Blocked" stroke="#ef4444" dot={false} isAnimationActive={false} /></ComposedChart></ResponsiveContainer>
        </Panel>
        <Panel title="Outcome mix" sub="How events ended" q={brk} empty={!brk.data?.byOutcome.length} h={240}>
          <ResponsiveContainer><PieChart><Pie data={brk.data?.byOutcome ?? []} dataKey="value" nameKey="name" innerRadius="45%" outerRadius="80%" stroke="none">{(brk.data?.byOutcome ?? []).map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip content={<ChartTip />} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer>
        </Panel>
        <Panel title="ATT&CK tactic coverage" sub="Alerts per tactic" q={det} empty={radar.length < 3} emptyText="Radar needs at least three tactics with alerts" h={260}>
          <ResponsiveContainer><RadarChart data={radar}><PolarGrid stroke={GRID} /><PolarAngleAxis dataKey="tactic" tick={AX} /><Radar dataKey="alerts" name="Alerts" stroke="#f472b6" fill="#f472b6" fillOpacity={0.35} isAnimationActive={false} /><Tooltip content={<ChartTip />} /></RadarChart></ResponsiveContainer>
        </Panel>
        <Panel title="Detections by rule" sub="Click a bar to open those alerts" q={det} empty={rules.length === 0} h={260}>
          <ResponsiveContainer><BarChart data={rules.slice(0, 10).map((d) => ({ rule: d.ruleId, alerts: d.alerts }))} layout="vertical"><CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tick={AX} allowDecimals={false} /><YAxis type="category" dataKey="rule" tick={AX} width={120} /><Tooltip content={<ChartTip />} />
            <Bar dataKey="alerts" name="Alerts" fill="#f97316" radius={[0, 3, 3, 0]} cursor="pointer" onClick={(d: any) => d?.rule && router.push(`/alerts${qs({ ruleId: d.rule })}`)} isAnimationActive={false} /></BarChart></ResponsiveContainer>
        </Panel>
        <Panel title="Top destination ports" q={dest} empty={!dest.data?.ports.length} h={260}>
          <RankBars color="#34d399" rows={(dest.data?.ports ?? []).map((p) => ({ label: `port ${p.port}`, value: p.events }))} fmtValue={fmtNum} />
        </Panel>
        <Panel title="Failed logins by user" q={ent} empty={!ent.data?.users.some((u) => u.failures)} emptyText="No failed authentication" h={240}>
          <RankBars color="#ef4444" rows={(ent.data?.users ?? []).filter((u) => u.failures).map((u) => ({ label: u.name, value: u.failures }))} onPick={(u) => router.push(`/logs${qs({ username: u })}`)} />
        </Panel>
        <Panel title="High-severity events by host" q={ent} empty={!ent.data?.hosts.some((h) => h.high)} emptyText="No high-severity host activity" h={240}>
          <RankBars color="#f97316" rows={(ent.data?.hosts ?? []).filter((h) => h.high).map((h) => ({ label: h.name, value: h.high }))} onPick={(h) => router.push(`/assets${qs({ q: h })}`)} />
        </Panel>
        <Panel title="Largest data destinations" sub="By bytes sent out" q={dest} empty={!dest.data?.ips.some((d) => d.bytes)} emptyText="No byte counts reported" h={240}>
          <RankBars mono color="#8b8cf8" rows={[...(dest.data?.ips ?? [])].sort((a, b) => b.bytes - a.bytes).filter((d) => d.bytes).map((d) => ({ label: d.destinationIp, value: d.bytes }))} fmtValue={fmtBytes} onPick={(ip) => router.push(`/ip-reputation${qs({ ip })}`)} />
        </Panel>
      </div>
      </>)}
    </div>
  );
}
