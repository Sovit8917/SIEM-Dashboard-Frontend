'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, api, Indicator, INDICATOR_TYPES, Page, qs, SEVERITIES } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { usePermissions } from '@/lib/permissions';
import { ago, Err, fmt, Modal, PageTitle, Pager, Panel, SeverityBadge, Spinner } from '@/components/ui';

interface Lookup { value: string; matched: boolean; matches: Indicator[] }
const blank = { type: 'IP', value: '', severity: 'MEDIUM', confidence: 50, source: 'manual', description: '', tags: '' };

export default function ThreatIntelPage() {
  const { can } = usePermissions();
  const [f, setF] = useState({ q: '', type: '', severity: '', active: '' });
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Page<Indicator> | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(blank);
  const [bulk, setBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [lookupVal, setLookupVal] = useState('');
  const [lookup, setLookup] = useState<Lookup | null>(null);

  const hits = useApi<Page<Alert>>(`/alerts${qs({ ruleId: 'THREAT_INTEL_MATCH', pageSize: 6 })}`, { live: ['alert:new', 'alert:updated'] });
  const load = useCallback(async () => {
    try { setRes(await api<Page<Indicator>>(`/threat-intel${qs({ ...f, page, pageSize: 20 })}`)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [f, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const msg = (e: unknown) => setError(e instanceof Error ? e.message : 'Request failed');

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/threat-intel', { method: 'POST', body: JSON.stringify({ type: form.type, value: form.value, severity: form.severity, confidence: Number(form.confidence), source: form.source || 'manual', description: form.description || undefined, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) }) });
      setAdding(false); setForm(blank); await load();
    } catch (err) { msg(err); }
  }
  async function importBulk(e: FormEvent) {
    e.preventDefault();
    try {
      // One indicator per line: type,value[,severity[,confidence]]
      const indicators = bulkText.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const [type, value, severity, confidence] = l.split(',').map((x) => x.trim());
        return { type: type.toUpperCase(), value, ...(severity ? { severity: severity.toUpperCase() } : {}), ...(confidence ? { confidence: Number(confidence) } : {}), source: 'import' };
      });
      await api('/threat-intel/bulk', { method: 'POST', body: JSON.stringify({ indicators }) });
      setBulk(false); setBulkText(''); await load();
    } catch (err) { msg(err); }
  }
  async function toggle(i: Indicator) { try { await api(`/threat-intel/${i.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !i.isActive }) }); await load(); } catch (e) { msg(e); } }
  async function remove(i: Indicator) {
    if (!confirm(`Delete indicator ${i.value}?`)) return;
    try { await api(`/threat-intel/${i.id}`, { method: 'DELETE' }); await load(); } catch (e) { msg(e); }
  }
  async function doLookup(e: FormEvent) {
    e.preventDefault();
    if (lookupVal.trim().length < 3) return;
    try { setLookup(await api<Lookup>(`/threat-intel/lookup${qs({ value: lookupVal.trim() })}`)); setError(''); } catch (err) { msg(err); setLookup(null); }
  }
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const canWrite = can('intel:write'), canDelete = can('intel:delete');

  return (
    <div className="space-y-3">
      <PageTitle title="Threat Intelligence">
        {canWrite && <button className="btn2" onClick={() => setBulk(true)}>Bulk import</button>}
        {canWrite && <button className="btn" onClick={() => setAdding(true)}>Add indicator</button>}
      </PageTitle>
      <form onSubmit={doLookup} className="card flex flex-wrap gap-2"><input className="inp flex-1" placeholder="Look up an IP, domain, URL, hash or email" value={lookupVal} onChange={(e) => setLookupVal(e.target.value)} /><button className="btn2">Lookup</button>
        {lookup && <div className="w-full text-sm">{lookup.matched ? <span className="text-red-300">Match: {lookup.matches.length} active indicator(s) — {lookup.matches.map((m) => `${m.type} ${m.severity}`).join(', ')}</span> : <span className="text-slate-400">No active indicator matches. This does not mean the value is safe.</span>}</div>}</form>
      <Panel title="Recent matches against your logs" sub="Alerts raised when an event contained an active indicator" q={hits} h="auto" empty={!hits.data?.data.length} emptyText="No log event has matched an active indicator yet"
        right={<Link href="/alerts?ruleId=THREAT_INTEL_MATCH" className="text-[11px] text-accent">All matches</Link>}>
        <ul className="space-y-1">{(hits.data?.data ?? []).map((a) => (
          <li key={a.id}><Link href={`/alerts${qs({ id: a.id })}`} className="flex items-center justify-between gap-3 rounded px-1.5 py-1 text-sm hover:bg-line/50"><div className="min-w-0"><div className="truncate text-[13px]">{a.title}</div><div className="text-[11px] text-slate-500">{ago(a.lastSeenAt)}{a.sourceIp ? ` · ${a.sourceIp}` : ''}{a.hostname ? ` · ${a.hostname}` : ''}</div></div><SeverityBadge value={a.severity} /></Link></li>))}</ul>
      </Panel>
      <div className="grid gap-2 sm:grid-cols-4">
        <input className="inp" placeholder="Search value…" value={f.q} onChange={(e) => set('q', e.target.value)} />
        <select className="inp" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="">All types</option>{INDICATOR_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="inp" value={f.severity} onChange={(e) => set('severity', e.target.value)}><option value="">All severities</option>{SEVERITIES.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="inp" value={f.active} onChange={(e) => set('active', e.target.value)}><option value="">Active & inactive</option><option value="true">Active</option><option value="false">Inactive</option></select>
      </div>
      <Err msg={error} />
      <div className="card overflow-x-auto !p-0">
        {!res ? <Spinner /> : (<>
          <table className="w-full min-w-[800px]"><thead className="border-b border-line"><tr><th className="th">Type</th><th className="th">Value</th><th className="th">Severity</th><th className="th">Confidence</th><th className="th">Source</th><th className="th">Tags</th><th className="th">Updated</th><th className="th"></th></tr></thead>
            <tbody>{res.data.map((i) => (
              <tr key={i.id} className={`border-b border-line/50 ${i.isActive ? '' : 'opacity-50'}`}>
                <td className="td">{i.type}</td><td className="td max-w-xs truncate font-mono text-xs" title={i.value}>{i.value}</td><td className="td"><SeverityBadge value={i.severity} /></td><td className="td">{i.confidence}%</td>
                <td className="td text-xs text-slate-400">{i.source}</td><td className="td text-xs text-slate-400">{i.tags.join(', ') || '—'}</td><td className="td text-xs text-slate-400">{fmt(i.updatedAt)}</td>
                <td className="td whitespace-nowrap">{canWrite && <button className="btn2 !px-2 !py-1 text-xs" onClick={() => toggle(i)}>{i.isActive ? 'Disable' : 'Enable'}</button>} {canDelete && <button className="btn2 !px-2 !py-1 text-xs" onClick={() => remove(i)}>Delete</button>}</td>
              </tr>))}
              {res.data.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>No indicators</td></tr>}</tbody></table>
          <Pager meta={res.meta} onPage={setPage} />
        </>)}
      </div>
      {adding && (
        <Modal title="Add indicator" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="space-y-2">
            <div className="grid grid-cols-2 gap-2"><select className="inp" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{INDICATOR_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
              <select className="inp" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{SEVERITIES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <input className="inp" required placeholder="Value" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
            <div className="grid grid-cols-2 gap-2"><input className="inp" type="number" min={0} max={100} title="Confidence" value={form.confidence} onChange={(e) => setForm({ ...form, confidence: Number(e.target.value) })} /><input className="inp" placeholder="Source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></div>
            <input className="inp" placeholder="Tags (comma separated)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            <textarea className="inp" rows={3} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <button className="btn w-full">Add</button>
          </form>
        </Modal>)}
      {bulk && (
        <Modal title="Bulk import indicators" onClose={() => setBulk(false)}>
          <form onSubmit={importBulk} className="space-y-2">
            <p className="text-xs text-slate-400">One per line: <code>type,value[,severity[,confidence]]</code> — max 500. Existing indicators are updated.</p>
            <textarea className="inp font-mono" rows={8} required placeholder={'IP,203.0.113.7,HIGH,80\nDOMAIN,evil.example.com'} value={bulkText} onChange={(e) => setBulkText(e.target.value)} />
            <button className="btn w-full">Import</button>
          </form>
        </Modal>)}
    </div>
  );
}
