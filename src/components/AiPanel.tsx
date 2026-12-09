'use client';
import { useState } from 'react';
import { AiAnalysis, AiResult, api } from '@/lib/api';
import { usePermissions } from '@/lib/permissions';
import Link from 'next/link';
import { Err, fmt, SEV_COLOR, SeverityBadge } from '@/components/ui';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function RiskRing({ value, color }: { value: number; color: string }) {
  const v = Math.min(100, Math.max(0, Math.round(value))), r = 22, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0" role="img" aria-label={`Risk score ${v} out of 100`}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="#16213b" strokeWidth="5" />
      <circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 28 28)" />
      <text x="28" y="32" textAnchor="middle" fontSize="13" fontWeight="600" fill="#e2e8f0">{v}</text>
    </svg>
  );
}

export function AiResultView({ r }: { r: AiResult }) {
  const [copied, setCopied] = useState(false);
  const fp = { LOW: 'text-green-300', MEDIUM: 'text-yellow-300', HIGH: 'text-red-300' }[r.falsePositiveLikelihood] || '';
  const color = SEV_COLOR[r.severity] ?? SEV_COLOR.INFO;
  const copy = async () => {
    const text = [`${r.threatType} (${r.severity}, risk ${Math.round(r.riskScore)}/100)`, r.summary, '', 'Recommended actions:', ...r.recommendedActions.map((a, i) => `${i + 1}. ${a}`)].join('\n');
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  };
  return (
    <div className="space-y-3 rounded-md border border-line bg-bg/70 p-3 text-sm" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="flex items-center gap-3">
        <RiskRing value={r.riskScore} color={color} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><SeverityBadge value={r.severity} /><span className="truncate text-sm font-medium text-slate-100">{r.threatType}</span></div>
          <div className={`mt-1 text-xs ${fp}`}>False-positive likelihood: {r.falsePositiveLikelihood}</div>
        </div>
        <button className="btn2 !px-2 !py-1 text-xs" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <p className="leading-relaxed text-slate-200">{r.summary}</p>
      {r.mitreTechniques.length > 0 && <div><div className="mb-1 text-xs text-slate-400">MITRE ATT&amp;CK</div><div className="flex flex-wrap gap-1">{r.mitreTechniques.map((t) => (
        <a key={t.id} target="_blank" rel="noopener noreferrer" href={`https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/`} className="rounded border border-line px-1.5 py-0.5 text-xs text-slate-300 hover:border-accent hover:text-accent"><span className="font-mono">{t.id}</span> {t.name}</a>))}</div></div>}
      {r.indicators.length > 0 && <div><div className="mb-1 text-xs text-slate-400">Indicators</div><ul className="space-y-0.5 text-xs">{r.indicators.map((i, k) => (
        <li key={k} className="flex items-center justify-between gap-2 rounded bg-panel2/50 px-2 py-1"><span className="truncate font-mono">{i}</span>
          {IPV4.test(i) ? <Link className="shrink-0 text-accent hover:underline" href={`/ip-reputation?ip=${encodeURIComponent(i)}`}>Investigate</Link> : <Link className="shrink-0 text-accent hover:underline" href={`/threat-intel`}>Intel</Link>}</li>))}</ul></div>}
      {r.recommendedActions.length > 0 && <div><div className="mb-1 text-xs text-slate-400">Recommended actions (advisory)</div><ol className="list-inside list-decimal space-y-0.5 text-xs text-slate-200">{r.recommendedActions.map((i, k) => <li key={k}>{i}</li>)}</ol></div>}
    </div>
  );
}

/** target: path under /ai, e.g. `/alerts/<id>`, `/incidents/<id>` or `/logs` with a body. */
export default function AiPanel({ path, body, initial = [] }: { path: string; body?: unknown; initial?: AiAnalysis[] }) {
  const { can } = usePermissions();
  const [items, setItems] = useState<AiAnalysis[]>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true); setError('');
    try {
      const a = await api<AiAnalysis>(`/ai${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      setItems((p) => [a, ...p.filter((x) => x.id !== a.id)]);
    } catch (e) { setError(e instanceof Error ? e.message : 'AI analysis failed'); }
    setBusy(false);
  }
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-slate-300">Gemini AI analysis</h3>
        {can('ai:analyze') && <button className="btn" disabled={busy} onClick={run}>{busy ? 'Analysing…' : items.length ? 'Re-analyse' : 'Analyse with AI'}</button>}
      </div>
      <Err msg={error} />
      {items.length === 0 && !busy && <div className="text-xs text-slate-500">{can('ai:analyze') ? 'No analysis yet.' : 'No analysis yet. Your role cannot request AI analysis.'}</div>}
      {items.slice(0, 3).map((a) => <div key={a.id}><div className="mb-1 text-xs text-slate-500">{a.model} · {fmt(a.createdAt)}</div><AiResultView r={a.result} /></div>)}
      <div className="text-[11px] text-slate-500">AI output is advisory only — verify before acting.</div>
    </div>
  );
}
