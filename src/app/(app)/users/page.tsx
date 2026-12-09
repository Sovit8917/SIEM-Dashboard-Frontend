'use client';
import { FormEvent, useState } from 'react';
import { api, Page, storedUser } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { usePermissions } from '@/lib/permissions';
import { ago, Err, Modal, PageTitle, Pager, Panel } from '@/components/ui';

interface U { id: string; email: string; name: string; role: string; isActive: boolean; lastLoginAt: string | null; createdAt: string }
const ROLES = ['ADMIN', 'SOC_MANAGER', 'ANALYST', 'VIEWER'];
const ROLE_NOTE: Record<string, string> = { ADMIN: 'Full access including users and log sources', SOC_MANAGER: 'Close incidents, view audit log and sources', ANALYST: 'Triage alerts, manage incidents, AI analysis, reports', VIEWER: 'Read-only dashboards, alerts, logs and incidents' };

export default function UsersPage() {
  const { can } = usePermissions();
  const [page, setPage] = useState(1);
  const res = useApi<Page<U>>(`/users?page=${page}&pageSize=25`);
  const [form, setForm] = useState({ email: '', name: '', password: '', role: 'VIEWER' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const write = can('users:write');
  const me = storedUser()?.id;

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/users', { method: 'POST', body: JSON.stringify(form) }); setCreating(false); setForm({ email: '', name: '', password: '', role: 'VIEWER' }); res.reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not create user'); } finally { setBusy(false); }
  }
  async function patch(u: U, body: Record<string, unknown>) {
    setError('');
    try { await api(`/users/${u.id}`, { method: 'PATCH', body: JSON.stringify(body) }); res.reload(); } catch (err) { setError(err instanceof Error ? err.message : 'Update failed'); }
  }
  async function reset(u: U) {
    const pw = prompt(`New password for ${u.email} (12+ characters, upper, lower, digit). All their sessions will be signed out.`);
    if (pw) await patch(u, { password: pw });
  }

  return (
    <div className="space-y-3">
      <PageTitle title="Users & roles" sub="There is no public sign-up. Role changes and deactivation sign the user out immediately.">{write && <button className="btn" onClick={() => setCreating(true)}>Add user</button>}</PageTitle>
      <Err msg={error} />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{ROLES.map((r) => <div key={r} className="card"><div className="text-xs font-medium text-slate-200">{r.replace('_', ' ')}</div><div className="text-[11px] text-slate-500">{ROLE_NOTE[r]}</div></div>)}</div>
      <Panel title="Accounts" q={res} h="auto" empty={false}>
        <div className="-mx-3.5 overflow-x-auto">
          <table className="w-full min-w-[720px]"><thead className="border-b border-line"><tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th">Last sign-in</th>{write && <th className="th" />}</tr></thead>
            <tbody>{(res.data?.data ?? []).map((u) => { const self = u.id === me; return (
              <tr key={u.id} className="border-b border-line/50"><td className="td">{u.name}{self && <span className="ml-1 text-[10px] text-slate-500">(you)</span>}</td><td className="td text-xs text-slate-400">{u.email}</td>
                <td className="td">{write && !self ? <select aria-label={`Role for ${u.email}`} className="inp !w-auto" value={u.role} onChange={(e) => patch(u, { role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select> : <span className="text-xs">{u.role.replace('_', ' ')}</span>}</td>
                <td className="td text-xs"><span className={u.isActive ? 'text-green-300' : 'text-slate-500'}>{u.isActive ? 'Active' : 'Disabled'}</span></td><td className="td text-xs text-slate-400">{ago(u.lastLoginAt)}</td>
                {write && <td className="td whitespace-nowrap text-right">{!self && <><button className="btn2 mr-1" onClick={() => patch(u, { isActive: !u.isActive })}>{u.isActive ? 'Disable' : 'Enable'}</button><button className="btn2" onClick={() => reset(u)}>Reset password</button></>}</td>}</tr>); })}</tbody></table>
          {res.data && <Pager meta={res.data.meta} onPage={setPage} />}
        </div>
      </Panel>
      {creating && (
        <Modal title="Add user" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-3">
            <div><label htmlFor="un" className="mb-1 block text-xs text-slate-400">Name</label><input id="un" className="inp" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label htmlFor="ue" className="mb-1 block text-xs text-slate-400">Email</label><input id="ue" type="email" className="inp" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label htmlFor="up" className="mb-1 block text-xs text-slate-400">Temporary password</label><input id="up" type="password" className="inp" required minLength={12} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><p className="mt-1 text-[11px] text-slate-500">At least 12 characters with upper case, lower case and a digit.</p></div>
            <div><label htmlFor="ur" className="mb-1 block text-xs text-slate-400">Role</label><select id="ur" className="inp" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></div>
            <Err msg={error} /><button className="btn w-full" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</button>
          </form>
        </Modal>)}
    </div>
  );
}
