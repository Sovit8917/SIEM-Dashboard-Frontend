'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GeoMapResp, qs, SEVERITIES } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import WorldMap from '@/components/WorldMap';
import { useRouter } from 'next/navigation';
import { useRealtime } from '@/lib/realtime';
import { formatTime } from '@/lib/time';
import { Kpi, PageTitle, Panel, SEV_COLOR, SeverityBadge } from '@/components/ui';
import { AX, ChartTip, Gradient, GRID, SEV_ORDER, SeverityLegend } from '@/components/charts';

export default function LivePage() {
  const router = useRouter();
  const { state, stats, feed, history, events } = useRealtime();
  const origins = useApi<GeoMapResp>(`/analytics/geo-map${qs({ hours: 1, limit: 100 })}`, { refreshMs: 30000, live: ['logs:ingested', 'alert:new'] });
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<{ h: typeof history; e: typeof events } | null>(null);
  const [minSev, setMinSev] = useState('INFO');
  const shown = paused && frozen ? frozen : { h: history, e: events };
  const toggle = () => { setFrozen(paused ? null : { h: history, e: events }); setPaused(!paused); };

  const data = useMemo(() => shown.h.map((p) => ({ ...p, t: formatTime(p.at) })), [shown.h]);
  const rank = (s: string) => SEVERITIES.indexOf(s as (typeof SEVERITIES)[number]);
  const rows = shown.e.filter((e) => rank(e.severity) >= rank(minSev));
  const eps = stats ? stats.eventsLastMinute / 60 : null;
  const peak = data.reduce((m, p) => Math.max(m, p.eps), 0);

  return (
    <div className="space-y-3">
      <PageTitle title="Live monitor" sub="Socket stream; rates are the trailing 60 seconds, sampled every 5 seconds.">
        <span className="text-xs text-slate-400">Socket: {state}</span>
        <button className="btn2" onClick={toggle}>{paused ? 'Resume' : 'Pause'}</button>
      </PageTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Events / second" color="#4cc2ff" value={eps == null ? '—' : eps.toFixed(2)} sub={`session peak ${peak.toFixed(2)}`} />
        <Kpi label="Events (last minute)" value={stats ? stats.eventsLastMinute.toLocaleString() : '—'} />
        <Kpi label="Active incidents" value={stats ? stats.openIncidents : '—'} />
        {(['CRITICAL', 'HIGH'] as const).map((s) => <Kpi key={s} label={`Open ${s.toLowerCase()} alerts`} color={SEV_COLOR[s]} value={stats?.openAlerts[s] || 0} />)}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="Ingestion rate" sub="Events per second, last ~15 minutes" empty={data.length < 2} emptyText="Collecting samples… a point arrives every 5 seconds" h={210}>
          <ResponsiveContainer><AreaChart data={data} margin={{ left: -10, right: 8, top: 4 }}><defs><Gradient id="lg" color="#4cc2ff" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={50} /><YAxis tick={AX} />
            <Tooltip content={<ChartTip fmtValue={(v) => `${v} EPS`} />} /><Area type="monotone" dataKey="eps" name="EPS" stroke="#4cc2ff" fill="url(#lg)" isAnimationActive={false} /></AreaChart></ResponsiveContainer>
        </Panel>
        <Panel title="Open alerts by severity" sub="Backlog over this session" right={<SeverityLegend />} empty={data.length < 2} emptyText="Collecting samples…" h={210}>
          <ResponsiveContainer><LineChart data={data} margin={{ left: -10, right: 8, top: 4 }}>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={50} /><YAxis tick={AX} allowDecimals={false} /><Tooltip content={<ChartTip />} />
            {SEV_ORDER.map((s) => <Line key={s} type="stepAfter" dataKey={s} stroke={SEV_COLOR[s]} dot={false} strokeWidth={s === 'CRITICAL' ? 2.2 : 1.4} isAnimationActive={false} />)}</LineChart></ResponsiveContainer>
        </Panel>
      </div>
      <Panel title="Live attack origins" sub={origins.data ? `Last hour · ${origins.data.stats.located} located of ${origins.data.stats.publicIps} public source IPs${origins.data.stats.privateIps ? ` · ${origins.data.stats.privateIps} private/internal not drawn` : ''}` : 'Last hour'} q={origins} empty={false} h={300}
        right={<Link href="/threat-map" className="text-[11px] text-accent">Open full map</Link>}>
        <WorldMap compact points={origins.data?.points ?? []} home={origins.data?.home} arcs onSelect={(p) => p && router.push(`/threat-map${qs({ ip: p.ip })}`)} />
      </Panel>
      <div className="grid gap-3 xl:grid-cols-3">
        <section className="card xl:col-span-2 !p-0">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <h2 className="text-[13px] font-medium text-slate-200">Event stream <span className="text-slate-500">({rows.length})</span></h2>
            <select aria-label="Minimum severity" className="inp !w-auto" value={minSev} onChange={(e) => setMinSev(e.target.value)}>{SEVERITIES.map((s) => <option key={s} value={s}>{s}+</option>)}</select>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[640px]"><tbody>
              {rows.length === 0 && <tr><td className="td text-slate-500">Waiting for events. Rows appear as sources ingest data.</td></tr>}
              {rows.slice(0, 120).map((e) => (
                <tr key={`${e.id}-${e.at}`} className="border-b border-line/40">
                  <td className="td whitespace-nowrap text-xs text-slate-500">{formatTime(e.timestamp)}</td>
                  <td className="td"><SeverityBadge value={e.severity} /></td>
                  <td className="td text-xs text-slate-400">{e.eventType}</td>
                  <td className="td font-mono text-xs">{e.sourceIp ? <Link href={`/ip-reputation${qs({ ip: e.sourceIp })}`} className="hover:text-accent">{e.sourceIp}</Link> : e.hostname || '—'}</td>
                  <td className="td max-w-xs truncate text-xs text-slate-300">{e.message}</td>
                </tr>))}
            </tbody></table>
          </div>
        </section>
        <section className="card !p-0">
          <div className="border-b border-line px-3 py-2"><h2 className="text-[13px] font-medium text-slate-200">Activity</h2></div>
          <ul className="max-h-[420px] space-y-1 overflow-auto p-2 text-sm">
            {feed.length === 0 && <li className="p-2 text-slate-500">Alerts, incidents and AI results appear here.</li>}
            {feed.filter((f) => f.kind !== 'logs').map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 rounded bg-bg/70 p-2">
                <div className="min-w-0"><span className="mr-2 text-[11px] text-slate-500">{formatTime(f.at)}</span>{f.href ? <Link href={f.href} className="hover:text-accent">{f.title}</Link> : f.title}</div>
                {f.severity && <SeverityBadge value={f.severity} />}
              </li>))}
          </ul>
        </section>
      </div>
    </div>
  );
}
