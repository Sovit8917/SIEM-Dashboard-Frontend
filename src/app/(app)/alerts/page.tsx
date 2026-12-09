'use client';
import { useCallback, useEffect, useState } from 'react';
import { ALERT_STATUSES, Alert, api, LogEvent, Page, qs, SEVERITIES } from '@/lib/api';
import AiPanel from '@/components/AiPanel';
import IpIntel from '@/components/IpIntel';
import Link from 'next/link';
import { useLiveRefresh } from '@/lib/realtime';
import { useInitialParams } from '@/lib/hooks';
import { usePermissions } from '@/lib/permissions';
import { Err, fmt, Modal, PageTitle, Pager, SeverityBadge, Spinner, StatusBadge } from '@/components/ui';

export default function AlertsPage() {
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [sourceIp, setSourceIp] = useState('');
  const [ruleId, setRuleId] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Page<Alert> | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<Alert | null>(null);

  const load = useCallback(async () => {
    try { setRes(await api<Page<Alert>>(`/alerts${qs({ status, severity, ruleId, sourceIp: sourceIp.trim(), page, pageSize: 20 })}`)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [status, severity, ruleId, sourceIp, page]);
  const { can } = usePermissions();
  useLiveRefresh(['alert:new', 'alert:updated'], load);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  useInitialParams(['status', 'severity', 'ruleId', 'sourceIp', 'id'], (v) => {
    if (v.status) setStatus(v.status); if (v.severity) setSeverity(v.severity); if (v.ruleId) setRuleId(v.ruleId); if (v.sourceIp) setSourceIp(v.sourceIp);
    if (v.id) void openAlert(v.id);
  });
  async function openAlert(id: string) {
    try { setSel(await api<Alert>(`/alerts/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }
  async function setAlertStatus(id: string, s: string) {
    try { const a = await api<Alert>(`/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ status: s }) }); setSel(null); await load(); void a; }
    catch (e) { setError(e instanceof Error ? e.message : 'Update failed'); }
  }

  return (
    <div>
      <PageTitle title="Security Alerts"><button className="btn2" onClick={load}>Refresh</button></PageTitle>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <select className="inp" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{ALERT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="inp" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
        <input className="inp" placeholder="Source IP" value={sourceIp} onChange={(e) => { setSourceIp(e.target.value); setPage(1); }} />
      </div>
      {ruleId && <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">Rule filter: <b className="text-slate-200">{ruleId}</b><button className="btn2 !py-0.5" onClick={() => { setRuleId(''); setPage(1); }}>Clear</button></div>}
      <Err msg={error} />
      <div className="card mt-3 overflow-x-auto !p-0">
        {!res ? <Spinner /> : (
          <>
            <table className="w-full min-w-[800px]"><thead className="border-b border-line"><tr><th className="th">Severity</th><th className="th">Title</th><th className="th">Status</th><th className="th">Source IP</th><th className="th">Assignee</th><th className="th">Last seen</th></tr></thead>
              <tbody>{res.data.map((a) => (
                <tr key={a.id} className="cursor-pointer border-b border-line/50 hover:bg-line/40" onClick={() => openAlert(a.id)}>
                  <td className="td"><SeverityBadge value={a.severity} /></td><td className="td">{a.title}</td><td className="td"><StatusBadge value={a.status} /></td>
                  <td className="td font-mono text-xs">{a.sourceIp || '—'}</td><td className="td">{a.assignee?.name || '—'}</td><td className="td text-slate-400">{fmt(a.lastSeenAt)}</td>
                </tr>))}
                {res.data.length === 0 && <tr><td className="td text-slate-500" colSpan={6}>No alerts found</td></tr>}</tbody></table>
            <Pager meta={res.meta} onPage={setPage} />
          </>)}
      </div>
      {sel && (
        <Modal title={sel.title} onClose={() => setSel(null)}>
          <div className="space-y-3 text-sm">
            <div className="flex gap-2"><SeverityBadge value={sel.severity} /><StatusBadge value={sel.status} /></div>
            <p className="text-slate-300">{sel.description}</p>
            <dl className="grid grid-cols-2 gap-2 text-xs text-slate-400">
              <div>Rule: <span className="text-slate-200">{sel.ruleId}</span></div><div>Source IP: <span className="text-slate-200">{sel.sourceIp || '—'}</span></div>
              <div>Host: <span className="text-slate-200">{sel.hostname || '—'}</span></div><div>User: <span className="text-slate-200">{sel.username || '—'}</span></div>
              <div>Tactic: <span className="text-slate-200">{sel.mitreTactic || '—'}</span></div><div>Technique: <span className="text-slate-200">{sel.mitreTechnique || '—'}</span></div>
              <div>First seen: <span className="text-slate-200">{fmt(sel.firstSeenAt)}</span></div><div>Last seen: <span className="text-slate-200">{fmt(sel.lastSeenAt)}</span></div>
            </dl>
            {sel.sourceIp && <IpIntel ip={sel.sourceIp} label="Source" />}
            {sel.incidentId && <div className="text-xs text-slate-400">Linked incident: <Link className="text-accent hover:underline" href={`/incidents/${sel.incidentId}`}>open incident</Link></div>}
            {sel.events && sel.events.length > 0 && (
              <div><div className="mb-1 text-xs font-medium text-slate-400">Evidence ({sel.events.length})</div>
                <ul className="max-h-40 space-y-1 overflow-auto text-xs">{sel.events.slice(0, 20).map((e: LogEvent) => <li key={e.id} className="rounded bg-bg p-2"><span className="text-slate-500">{fmt(e.timestamp)}</span> {e.message}</li>)}</ul></div>)}
            <AiPanel key={sel.id} path={`/alerts/${sel.id}`} initial={sel.analyses} />
            {can('alerts:write') && <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {sel.status === 'OPEN' && <button className="btn" onClick={() => setAlertStatus(sel.id, 'ACKNOWLEDGED')}>Acknowledge</button>}
              {sel.status !== 'RESOLVED' && <button className="btn2" onClick={() => setAlertStatus(sel.id, 'RESOLVED')}>Resolve</button>}
              {sel.status !== 'FALSE_POSITIVE' && <button className="btn2" onClick={() => setAlertStatus(sel.id, 'FALSE_POSITIVE')}>False positive</button>}
              {sel.status !== 'OPEN' && <button className="btn2" onClick={() => setAlertStatus(sel.id, 'OPEN')}>Reopen</button>}
            </div>}
          </div>
        </Modal>)}
    </div>
  );
}
