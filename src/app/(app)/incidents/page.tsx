'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Incident, INCIDENT_STATUSES, Page, qs, SEVERITIES } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { usePermissions } from '@/lib/permissions';
import { Err, fmt, Modal, PageTitle, Pager, SeverityBadge, Spinner, StatusBadge } from '@/components/ui';

export default function IncidentsPage() {
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Page<Incident> | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', severity: 'MEDIUM' });
  const [formErr, setFormErr] = useState('');

  const load = useCallback(async () => {
    try { setRes(await api<Page<Incident>>(`/incidents${qs({ status, severity, page, pageSize: 20 })}`)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [status, severity, page]);
  const { can } = usePermissions();
  useLiveRefresh(['incident:new', 'incident:updated'], load);
  useEffect(() => { load(); }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault(); setFormErr('');
    try {
      await api('/incidents', { method: 'POST', body: JSON.stringify(form) });
      setCreating(false); setForm({ title: '', description: '', severity: 'MEDIUM' }); await load();
    } catch (err) { setFormErr(err instanceof Error ? err.message : 'Failed'); }
  }

  return (
    <div>
      <PageTitle title="Incidents">{can('incidents:write') && <button className="btn" onClick={() => setCreating(true)}>New incident</button>}</PageTitle>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <select className="inp" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{INCIDENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="inp" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }}><option value="">All severities</option>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <Err msg={error} />
      <div className="card mt-3 overflow-x-auto !p-0">
        {!res ? <Spinner /> : (<>
          <table className="w-full min-w-[760px]"><thead className="border-b border-line"><tr><th className="th">#</th><th className="th">Title</th><th className="th">Severity</th><th className="th">Status</th><th className="th">Assignee</th><th className="th">Alerts</th><th className="th">Due</th></tr></thead>
            <tbody>{res.data.map((i) => (
              <tr key={i.id} className="border-b border-line/50 hover:bg-line/40">
                <td className="td text-slate-400">{i.number}</td><td className="td"><Link href={`/incidents/${i.id}`} className="text-accent hover:underline">{i.title}</Link></td>
                <td className="td"><SeverityBadge value={i.severity} /></td><td className="td"><StatusBadge value={i.status} /></td><td className="td">{i.assignee?.name || '—'}</td>
                <td className="td">{i._count?.alerts ?? 0}</td><td className="td text-slate-400">{fmt(i.dueAt)}</td>
              </tr>))}
              {res.data.length === 0 && <tr><td className="td text-slate-500" colSpan={7}>No incidents found</td></tr>}</tbody></table>
          <Pager meta={res.meta} onPage={setPage} />
        </>)}
      </div>
      {creating && (
        <Modal title="New incident" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-3">
            <Err msg={formErr} />
            <input className="inp" placeholder="Title (min 5 chars)" required minLength={5} maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <textarea className="inp" rows={4} placeholder="Description" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <select className="inp" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn w-full">Create</button>
          </form>
        </Modal>)}
    </div>
  );
}
