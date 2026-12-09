'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, Incident, INCIDENT_STATUSES } from '@/lib/api';
import AiPanel from '@/components/AiPanel';
import { useLiveRefresh } from '@/lib/realtime';
import { usePermissions } from '@/lib/permissions';
import { Err, fmt, PageTitle, SeverityBadge, Spinner, StatusBadge } from '@/components/ui';

const next: Record<string, string[]> = {
  OPEN: ['INVESTIGATING', 'RESOLVED'], INVESTIGATING: ['CONTAINED', 'RESOLVED'],
  CONTAINED: ['INVESTIGATING', 'RESOLVED'], RESOLVED: ['INVESTIGATING', 'CLOSED'], CLOSED: [],
};

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const [inc, setInc] = useState<Incident | null>(null);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [resolution, setResolution] = useState('');

  const load = useCallback(async () => {
    try { setInc(await api<Incident>(`/incidents/${id}`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [id]);
  const { can } = usePermissions();
  useLiveRefresh(['incident:updated', 'alert:updated'], load);
  useEffect(() => { load(); }, [load]);

  async function move(status: string) {
    try {
      await api(`/incidents/${id}/status`, { method: 'POST', body: JSON.stringify({ status, resolution: resolution.trim() || undefined }) });
      setResolution(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }
  async function addComment(e: FormEvent) {
    e.preventDefault();
    try { await api(`/incidents/${id}/comments`, { method: 'POST', body: JSON.stringify({ message: comment }) }); setComment(''); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }

  if (!inc) return <>{error ? <Err msg={error} /> : <Spinner />}</>;
  const closeOk = can('incidents:close');
  const options = (next[inc.status] || []).filter((s) => (s === 'CLOSED' ? closeOk : true)).filter(() => can('incidents:write'));
  void INCIDENT_STATUSES;
  return (
    <div className="space-y-4">
      <Link href="/incidents" className="text-sm text-accent">← Incidents</Link>
      <PageTitle title={`#${inc.number} ${inc.title}`} />
      <Err msg={error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-3 lg:col-span-2">
          <div className="flex flex-wrap gap-2"><SeverityBadge value={inc.severity} /><StatusBadge value={inc.status} /></div>
          <p className="whitespace-pre-wrap text-sm text-slate-300">{inc.description}</p>
          <dl className="grid grid-cols-2 gap-2 text-xs text-slate-400">
            <div>Assignee: <span className="text-slate-200">{inc.assignee?.name || '—'}</span></div><div>Created by: <span className="text-slate-200">{inc.createdBy?.name || '—'}</span></div>
            <div>Created: <span className="text-slate-200">{fmt(inc.createdAt)}</span></div><div>SLA due: <span className="text-slate-200">{fmt(inc.dueAt)}</span></div>
          </dl>
          {inc.resolution && <div className="rounded bg-bg p-3 text-sm"><div className="text-xs text-slate-400">Resolution</div>{inc.resolution}</div>}
          {options.length > 0 && (
            <div className="space-y-2 border-t border-line pt-3">
              <input className="inp" placeholder="Resolution note (optional, used when resolving)" value={resolution} onChange={(e) => setResolution(e.target.value)} />
              <div className="flex flex-wrap gap-2">{options.map((s) => <button key={s} className="btn2" onClick={() => move(s)}>Move to {s}</button>)}</div>
            </div>)}
          <AiPanel path={`/incidents/${inc.id}`} initial={(inc as unknown as { analyses?: import('@/lib/api').AiAnalysis[] }).analyses} />
          <div><h3 className="mb-2 text-sm font-medium text-slate-300">Linked alerts ({inc.alerts?.length || 0})</h3>
            <ul className="space-y-1 text-sm">{inc.alerts?.map((a) => <li key={a.id} className="flex items-center justify-between rounded bg-bg p-2"><span className="truncate">{a.title}</span><SeverityBadge value={a.severity} /></li>)}
              {!inc.alerts?.length && <li className="text-slate-500">None</li>}</ul></div>
        </div>
        <div className="card">
          <h3 className="mb-2 text-sm font-medium text-slate-300">Timeline</h3>
          <ul className="mb-3 max-h-96 space-y-2 overflow-auto text-sm">{inc.timeline?.map((t) => (
            <li key={t.id} className="rounded bg-bg p-2"><div className="text-xs text-slate-500">{fmt(t.createdAt)} · {t.author?.name} · {t.type}</div>{t.message}</li>))}</ul>
          {inc.status !== 'CLOSED' && can('incidents:write') && (
            <form onSubmit={addComment} className="space-y-2"><textarea className="inp" rows={3} required placeholder="Add note" value={comment} onChange={(e) => setComment(e.target.value)} /><button className="btn w-full">Add note</button></form>)}
        </div>
      </div>
    </div>
  );
}
