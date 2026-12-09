'use client';
import { useEffect, useState } from 'react';
import { api, LogEvent, Page, qs, Alert } from '@/lib/api';
import { useApi, useInitialParams } from '@/lib/hooks';
import { Err, fmtNum, Modal, PageTitle, Pager, Panel, RANGES, SeverityBadge, Seg, ago, fmt } from '@/components/ui';

interface Asset { hostname: string; events: number; ips: number; highEvents: number; firstSeen: string; lastSeen: string; eventTypes: string[]; openAlerts: number; risk: number }
interface Detail { hostname: string; totalEvents: number; events: LogEvent[]; alerts: Alert[] }
const R = [...RANGES.filter((r) => r.v !== 1), { v: 2160, l: '90d' }];
const riskColor = (r: number) => (r >= 60 ? '#ef4444' : r >= 25 ? '#f97316' : r > 0 ? '#eab308' : '#34d399');

export default function AssetsPage() {
  const [hours, setHours] = useState(168);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  useInitialParams(['q'], (v) => setQ(v.q));
  useEffect(() => { const t = setTimeout(() => { setDebounced(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const res = useApi<Page<Asset>>(`/assets${qs({ hours, q: debounced, page, pageSize: 20 })}`, { refreshMs: 60000 });

  async function open(h: string) {
    try { setSel(await api<Detail>(`/assets/${encodeURIComponent(h)}`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Failed to load asset'); }
  }
  return (
    <div className="space-y-3">
      <PageTitle title="Assets" sub="Discovered automatically from hostnames seen in your telemetry; risk comes from open alerts on each host."><Seg value={hours} options={R} onChange={(h) => { setHours(h); setPage(1); }} /></PageTitle>
      <input className="inp max-w-sm" placeholder="Filter by hostname…" aria-label="Filter hostnames" value={q} onChange={(e) => setQ(e.target.value)} />
      <Err msg={error} />
      <Panel title="Asset inventory" q={res} h="auto" empty={false}>
        <div className="-mx-3.5 overflow-x-auto">
          <table className="w-full min-w-[820px]"><thead className="border-b border-line"><tr><th className="th">Host</th><th className="th">Risk</th><th className="th">Open alerts</th><th className="th">Events</th><th className="th">High/Critical</th><th className="th">Source IPs</th><th className="th">Activity</th><th className="th">Last seen</th></tr></thead>
            <tbody>{(res.data?.data ?? []).map((a) => (
              <tr key={a.hostname} className="cursor-pointer border-b border-line/50 hover:bg-line/40" tabIndex={0} onClick={() => open(a.hostname)} onKeyDown={(e) => e.key === 'Enter' && open(a.hostname)}>
                <td className="td font-medium">{a.hostname}</td>
                <td className="td"><div className="flex items-center gap-2"><div className="h-1.5 w-16 overflow-hidden rounded bg-line"><div className="h-full" style={{ width: `${a.risk}%`, background: riskColor(a.risk) }} /></div><span className="text-xs" style={{ color: riskColor(a.risk) }}>{a.risk}</span></div></td>
                <td className="td">{a.openAlerts}</td><td className="td">{fmtNum(a.events)}</td><td className="td">{a.highEvents}</td><td className="td">{a.ips}</td>
                <td className="td max-w-[200px] truncate text-xs text-slate-400">{a.eventTypes.join(', ')}</td><td className="td text-xs text-slate-400">{ago(a.lastSeen)}</td></tr>))}
              {res.data && res.data.data.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>No hosts found. Assets appear when events include a hostname.</td></tr>}</tbody></table>
          {res.data && <Pager meta={res.data.meta} onPage={setPage} />}
        </div>
      </Panel>
      {sel && (
        <Modal wide title={sel.hostname} onClose={() => setSel(null)}>
          <div className="space-y-3 text-sm">
            <div className="text-xs text-slate-400">{sel.totalEvents.toLocaleString()} events recorded for this host</div>
            <div><div className="mb-1 text-xs font-medium text-slate-300">Recent alerts</div>
              <ul className="space-y-1">{sel.alerts.length === 0 && <li className="text-xs text-slate-500">No alerts for this host</li>}{sel.alerts.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 rounded bg-bg p-2 text-xs"><span className="truncate">{a.title}</span><span className="flex shrink-0 items-center gap-2"><span className="text-slate-500">{a.status}</span><SeverityBadge value={a.severity} /></span></li>)}</ul></div>
            <div><div className="mb-1 text-xs font-medium text-slate-300">Recent events</div>
              <ul className="max-h-60 space-y-1 overflow-auto">{sel.events.map((e) => <li key={e.id} className="rounded bg-bg p-2 text-xs"><span className="text-slate-500">{fmt(e.timestamp)}</span> <SeverityBadge value={e.severity} /> {e.message}</li>)}</ul></div>
          </div>
        </Modal>)}
    </div>
  );
}
