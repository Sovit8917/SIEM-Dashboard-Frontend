'use client';
import { useState } from 'react';
import { Page, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { localInputToUtcIso } from '@/lib/time';
import { fmt, Modal, PageTitle, Pager, Panel } from '@/components/ui';

interface Row { id: string; actorEmail: string | null; action: string; entity: string; entityId: string | null; ip: string | null; userAgent: string | null; requestId: string | null; metadata: unknown; createdAt: string }
const toIso = localInputToUtcIso;

export default function AuditPage() {
  const [f, setF] = useState({ action: '', entity: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Row | null>(null);
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const res = useApi<Page<Row>>(`/audit-logs${qs({ action: f.action.trim(), entity: f.entity.trim(), from: toIso(f.from), to: toIso(f.to), page, pageSize: 30 })}`);

  return (
    <div className="space-y-3">
      <PageTitle title="Audit log" sub="Append-only record of who did what. Read-only for managers and admins."><button className="btn2" onClick={res.reload}>Refresh</button></PageTitle>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input className="inp" aria-label="Action" placeholder="Action (e.g. user.updated)" value={f.action} onChange={(e) => set('action', e.target.value)} />
        <input className="inp" aria-label="Entity" placeholder="Entity (e.g. alert)" value={f.entity} onChange={(e) => set('entity', e.target.value)} />
        <input className="inp" type="datetime-local" aria-label="From" value={f.from} onChange={(e) => set('from', e.target.value)} />
        <input className="inp" type="datetime-local" aria-label="To" value={f.to} onChange={(e) => set('to', e.target.value)} />
      </div>
      <Panel title="Events" q={res} h="auto" empty={false}>
        <div className="-mx-3.5 overflow-x-auto">
          <table className="w-full min-w-[760px]"><thead className="border-b border-line"><tr><th className="th">Time</th><th className="th">Actor</th><th className="th">Action</th><th className="th">Entity</th><th className="th">IP</th></tr></thead>
            <tbody>{(res.data?.data ?? []).map((r) => (
              <tr key={r.id} tabIndex={0} className="cursor-pointer border-b border-line/50 hover:bg-line/40" onClick={() => setSel(r)} onKeyDown={(e) => e.key === 'Enter' && setSel(r)}>
                <td className="td whitespace-nowrap text-xs text-slate-400">{fmt(r.createdAt)}</td><td className="td">{r.actorEmail || 'system'}</td><td className="td font-mono text-xs">{r.action}</td>
                <td className="td text-xs">{r.entity}{r.entityId ? <span className="text-slate-500"> {r.entityId.slice(0, 8)}</span> : null}</td><td className="td font-mono text-xs">{r.ip || '—'}</td></tr>))}
              {res.data && res.data.data.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>No audit entries match</td></tr>}</tbody></table>
          {res.data && <Pager meta={res.data.meta} onPage={setPage} />}
        </div>
      </Panel>
      {sel && (
        <Modal title={sel.action} onClose={() => setSel(null)}>
          <dl className="space-y-1.5 text-xs">
            <div>Time: <b>{fmt(sel.createdAt)}</b></div><div>Actor: <b>{sel.actorEmail || 'system'}</b></div><div>Entity: <b>{sel.entity} {sel.entityId}</b></div><div>IP: <b>{sel.ip || '—'}</b></div><div>Request ID: <b className="font-mono">{sel.requestId || '—'}</b></div>
            <div className="break-all text-slate-400">{sel.userAgent}</div>
            <pre className="max-h-60 overflow-auto rounded bg-bg p-2 font-mono text-[11px] text-slate-300">{JSON.stringify(sel.metadata ?? {}, null, 2)}</pre>
          </dl>
        </Modal>)}
    </div>
  );
}
