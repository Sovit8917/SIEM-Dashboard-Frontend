'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, EVENT_TYPES, LogEvent, Page, qs, SEVERITIES } from '@/lib/api';
import AiPanel from '@/components/AiPanel';
import IpIntel from '@/components/IpIntel';
import { useLiveRefresh } from '@/lib/realtime';
import { useInitialParams } from '@/lib/hooks';
import { usePermissions } from '@/lib/permissions';
import { localInputToUtcIso } from '@/lib/time';
import { Err, fmt, Modal, PageTitle, Pager, SeverityBadge, Spinner } from '@/components/ui';

const toIso = localInputToUtcIso;

export default function LogsPage() {
  const [f, setF] = useState({ q: '', eventType: '', severity: '', sourceIp: '', destinationIp: '', username: '', hostname: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Page<LogEvent> | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<LogEvent | null>(null);
  const { can } = usePermissions();
  const [picked, setPicked] = useState<string[]>([]);
  const [showAi, setShowAi] = useState(false);
  const [live, setLive] = useState(true);
  useInitialParams(['q', 'eventType', 'severity', 'sourceIp', 'destinationIp', 'username', 'hostname'], (v) => setF((p) => ({ ...p, ...v })));
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };

  const load = useCallback(async () => {
    try {
      const r = await api<Page<LogEvent>>(`/logs${qs({ ...f, from: toIso(f.from), to: toIso(f.to), sourceIp: f.sourceIp.trim(), destinationIp: f.destinationIp.trim(), page, pageSize: 25 })}`);
      setRes(r); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [f, page]);
  useLiveRefresh(['logs:ingested'], () => { if (live && page === 1) load(); }, 1500);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);

  return (
    <div>
      <PageTitle title="SIEM Logs"><label className="flex items-center gap-1 text-xs text-slate-400"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />Live tail</label>{can('ai:analyze') && <button className="btn" disabled={picked.length === 0 || picked.length > 50} onClick={() => setShowAi(true)}>AI analyse ({picked.length})</button>}<button className="btn2" onClick={load}>Refresh</button>
        <button className="btn2" onClick={() => { setF({ q: '', eventType: '', severity: '', sourceIp: '', destinationIp: '', username: '', hostname: '', from: '', to: '' }); setPage(1); }}>Clear</button></PageTitle>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input className="inp lg:col-span-2" placeholder="Search message…" value={f.q} onChange={(e) => set('q', e.target.value)} />
        <select className="inp" value={f.eventType} onChange={(e) => set('eventType', e.target.value)}><option value="">All event types</option>{EVENT_TYPES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="inp" value={f.severity} onChange={(e) => set('severity', e.target.value)}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
        <input className="inp" placeholder="Source IP" value={f.sourceIp} onChange={(e) => set('sourceIp', e.target.value)} />
        <input className="inp" placeholder="Destination IP" value={f.destinationIp} onChange={(e) => set('destinationIp', e.target.value)} />
        <input className="inp" placeholder="Username" value={f.username} onChange={(e) => set('username', e.target.value)} />
        <input className="inp" placeholder="Hostname" value={f.hostname} onChange={(e) => set('hostname', e.target.value)} />
        <div className="grid grid-cols-2 gap-2"><input className="inp" type="datetime-local" title="From" value={f.from} onChange={(e) => set('from', e.target.value)} /><input className="inp" type="datetime-local" title="To" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
      </div>
      <Err msg={error} />
      <div className="card mt-3 overflow-x-auto !p-0">
        {!res ? <Spinner /> : (<>
          <table className="w-full min-w-[900px]"><thead className="border-b border-line"><tr><th className="th w-8"></th><th className="th">Time</th><th className="th">Severity</th><th className="th">Type</th><th className="th">Source IP</th><th className="th">User</th><th className="th">Host</th><th className="th">Message</th></tr></thead>
            <tbody>{res.data.map((e) => (
              <tr key={e.id} className="cursor-pointer border-b border-line/50 hover:bg-line/40" onClick={() => setSel(e)}>
                <td className="td" onClick={(ev) => ev.stopPropagation()}>{can('ai:analyze') && <input type="checkbox" checked={picked.includes(e.id)} onChange={(ev) => setPicked((p) => ev.target.checked ? [...p, e.id] : p.filter((x) => x !== e.id))} />}</td>
                <td className="td whitespace-nowrap text-slate-400">{fmt(e.timestamp)}</td><td className="td"><SeverityBadge value={e.severity} /></td><td className="td">{e.eventType}</td>
                <td className="td font-mono text-xs">{e.sourceIp || '—'}</td><td className="td">{e.username || '—'}</td><td className="td">{e.hostname || '—'}</td><td className="td max-w-md truncate">{e.message}</td>
              </tr>))}
              {res.data.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>No events found</td></tr>}</tbody></table>
          <Pager meta={res.meta} onPage={setPage} />
        </>)}
      </div>
      {sel && (
        <Modal title="Event details" onClose={() => setSel(null)}>
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><SeverityBadge value={sel.severity} /><span className="text-xs text-slate-400">{sel.eventType}{sel.action ? ` · ${sel.action}` : ''}{sel.outcome ? ` · ${sel.outcome}` : ''}</span><span className="ml-auto text-xs text-slate-500">{fmt(sel.timestamp)}</span></div>
            <p className="text-slate-200">{sel.message}</p>
            <dl className="grid grid-cols-2 gap-2 text-xs text-slate-400">
              <div>User: <span className="text-slate-200">{sel.username || '—'}</span></div><div>Host: <span className="text-slate-200">{sel.hostname || '—'}</span></div>
              <div>Destination port: <span className="text-slate-200">{sel.destinationPort ?? '—'}</span></div><div>Event ID: <span className="font-mono text-slate-200">{sel.id.slice(0, 8)}</span></div>
            </dl>
            {sel.sourceIp && <IpIntel ip={sel.sourceIp} label="Source" />}
            {sel.destinationIp && <IpIntel ip={sel.destinationIp} label="Destination" />}
            <div className="flex flex-wrap gap-2">
              {sel.username && <button className="btn2" onClick={() => { set('username', sel.username!); setSel(null); }}>Filter by this user</button>}
              {sel.hostname && <button className="btn2" onClick={() => { set('hostname', sel.hostname!); setSel(null); }}>Filter by this host</button>}
              {sel.sourceIp && <button className="btn2" onClick={() => { set('sourceIp', sel.sourceIp!); setSel(null); }}>Filter by source IP</button>}
              {can('ai:analyze') && <button className="btn" onClick={() => { setPicked([sel.id]); setSel(null); setShowAi(true); }}>Analyse with AI</button>}
            </div>
            <details><summary className="cursor-pointer text-xs text-slate-400">Raw event</summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded bg-bg p-3 text-xs">{JSON.stringify(sel, null, 2)}</pre></details>
          </div>
        </Modal>)}
      {showAi && (
        <Modal title={`AI analysis of ${picked.length} event(s)`} onClose={() => setShowAi(false)}>
          <AiPanel path="/logs" body={{ logIds: picked }} />
        </Modal>)}
    </div>
  );
}
