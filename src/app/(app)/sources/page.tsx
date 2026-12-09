'use client';
import { FormEvent, useState } from 'react';
import { api, API_ORIGIN } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { usePermissions } from '@/lib/permissions';
import { ago, Err, fmtNum, Modal, PageTitle, Panel } from '@/components/ui';

interface Src { id: string; name: string; type: string; description: string | null; keyPrefix: string; isActive: boolean; lastSeenAt: string | null; createdAt: string }
interface Health { data: { id: string; status: string; events: number; eventsPerHour: number }[] }
const COLOR: Record<string, string> = { healthy: '#34d399', stale: '#eab308', silent: '#ef4444', never_seen: '#64748b', disabled: '#475569' };
const TYPES = ['firewall', 'endpoint', 'web_server', 'identity', 'network', 'cloud', 'application', 'other'];

export default function SourcesPage() {
  const { can } = usePermissions();
  const list = useApi<{ data: Src[] }>('/sources', { refreshMs: 30000 });
  const health = useApi<Health>('/analytics/source-health?hours=24', { refreshMs: 30000 });
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'firewall', description: '' });
  const [secret, setSecret] = useState<{ name: string; key: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const h = new Map((health.data?.data ?? []).map((x) => [x.id, x]));
  const write = can('sources:write');

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api<Src & { apiKey: string }>('/sources', { method: 'POST', body: JSON.stringify({ ...form, description: form.description || undefined }) });
      setSecret({ name: r.name, key: r.apiKey }); setCreating(false); setForm({ name: '', type: 'firewall', description: '' }); list.reload();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create source'); } finally { setBusy(false); }
  }
  async function toggle(s: Src) {
    try { await api(`/sources/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) }); list.reload(); health.reload(); } catch (err) { setError(err instanceof Error ? err.message : 'Update failed'); }
  }
  async function rotate(s: Src) {
    if (!confirm(`Rotate the API key for "${s.name}"? The current key stops working immediately.`)) return;
    try { const r = await api<Src & { apiKey: string }>(`/sources/${s.id}/rotate-key`, { method: 'POST' }); setSecret({ name: r.name, key: r.apiKey }); list.reload(); } catch (err) { setError(err instanceof Error ? err.message : 'Rotation failed'); }
  }

  return (
    <div className="space-y-3">
      <PageTitle title="Log sources" sub="Systems that send events to the ingestion API with a per-source key.">{write && <button className="btn" onClick={() => setCreating(true)}>Register source</button>}</PageTitle>
      <Err msg={error} />
      <Panel title="Registered sources" q={list} h="auto" empty={false}>
        <div className="-mx-3.5 overflow-x-auto">
          <table className="w-full min-w-[820px]"><thead className="border-b border-line"><tr><th className="th">Name</th><th className="th">Type</th><th className="th">Health</th><th className="th">Key</th><th className="th">Last seen</th><th className="th text-right">Events (24h)</th><th className="th text-right">Per hour</th>{write && <th className="th" />}</tr></thead>
            <tbody>{(list.data?.data ?? []).map((s) => { const x = h.get(s.id); const st = x?.status ?? (s.isActive ? 'never_seen' : 'disabled'); return (
              <tr key={s.id} className="border-b border-line/50"><td className="td"><div className="font-medium">{s.name}</div>{s.description && <div className="text-[11px] text-slate-500">{s.description}</div>}</td><td className="td text-xs text-slate-400">{s.type}</td>
                <td className="td"><span className="flex items-center gap-1.5 text-xs"><i className="h-2 w-2 rounded-full" style={{ background: COLOR[st] }} />{st.replace('_', ' ')}</span></td>
                <td className="td font-mono text-xs text-slate-400">{s.keyPrefix}…</td><td className="td text-xs text-slate-400">{ago(s.lastSeenAt)}</td><td className="td text-right">{fmtNum(x?.events ?? 0)}</td><td className="td text-right">{x?.eventsPerHour ?? 0}</td>
                {write && <td className="td whitespace-nowrap text-right"><button className="btn2 mr-1" onClick={() => toggle(s)}>{s.isActive ? 'Disable' : 'Enable'}</button><button className="btn2" onClick={() => rotate(s)}>Rotate key</button></td>}</tr>); })}
              {list.data && list.data.data.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>No sources yet.{write ? ' Register one to get an ingestion key.' : ''}</td></tr>}</tbody></table>
        </div>
      </Panel>
      <div className="card text-xs text-slate-400">
        <div className="mb-1 font-medium text-slate-300">Sending events</div>
        <code className="block overflow-x-auto whitespace-pre rounded bg-bg p-2 font-mono text-[11px] text-slate-300">{`curl -X POST ${API_ORIGIN}/api/v1/ingest \\\n  -H "X-API-Key: <source key>" -H "Content-Type: application/json" \\\n  -d '{"events":[{"eventType":"authentication","severity":"LOW","sourceIp":"203.0.113.9","outcome":"failure","message":"Failed login"}]}'`}</code>
      </div>
      {creating && (
        <Modal title="Register log source" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-3">
            <div><label className="mb-1 block text-xs text-slate-400" htmlFor="sn">Name</label><input id="sn" className="inp" required minLength={2} maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="mb-1 block text-xs text-slate-400" htmlFor="st">Type</label><select id="st" className="inp" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label className="mb-1 block text-xs text-slate-400" htmlFor="sd">Description</label><input id="sd" className="inp" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <button className="btn w-full" disabled={busy}>{busy ? 'Creating…' : 'Create source'}</button>
          </form>
        </Modal>)}
      {secret && (
        <Modal title={`API key for ${secret.name}`} onClose={() => setSecret(null)}>
          <p className="mb-2 text-sm text-slate-300">Copy this key now. It is shown once and cannot be retrieved later.</p>
          <code className="block break-all rounded bg-bg p-2 font-mono text-xs text-accent">{secret.key}</code>
          <div className="mt-3 flex gap-2"><button className="btn" onClick={() => navigator.clipboard?.writeText(secret.key)}>Copy</button><button className="btn2" onClick={() => setSecret(null)}>Done</button></div>
        </Modal>)}
    </div>
  );
}
