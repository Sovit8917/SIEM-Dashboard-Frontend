'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CoverageRow, MitreRow, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { TACTICS, techniqueName } from '@/lib/mitre';
import { ago, Modal, PageTitle, Panel, RANGES, SEV_COLOR, SeverityBadge, Seg } from '@/components/ui';

const R = [...RANGES, { v: 2160, l: '90d' }];

export default function MitrePage() {
  const router = useRouter();
  const [hours, setHours] = useState(720);
  const [sel, setSel] = useState<MitreRow | null>(null);
  const [showCoverage, setShowCoverage] = useState(true);
  const q = useApi<{ data: MitreRow[] }>(`/analytics/mitre${qs({ hours })}`, { live: ['alert:new'] });
  const cov = useApi<{ data: CoverageRow[] }>(`/analytics/detection-coverage${qs({ hours })}`, { live: ['alert:new'] });
  const rows = q.data?.data ?? [];
  // Rules that exist in the engine but have not fired in this window: "covered, quiet". Real catalogue, real counts.
  const quiet = useMemo(() => (cov.data?.data ?? []).filter((r) => r.alerts === 0), [cov.data]);
  const coveredTactics = useMemo(() => new Set((cov.data?.data ?? []).map((r) => r.tactic)), [cov.data]);

  const { columns, other, max } = useMemo(() => {
    const byTactic = new Map<string, MitreRow[]>();
    for (const r of rows) { const k = r.tactic || 'Unmapped'; byTactic.set(k, [...(byTactic.get(k) ?? []), r]); }
    const quietBy = new Map<string, CoverageRow[]>();
    for (const r of showCoverage ? quiet : []) quietBy.set(r.tactic, [...(quietBy.get(r.tactic) ?? []), r]);
    const known = new Set(TACTICS.map((t) => t.name));
    return {
      columns: TACTICS.map((t) => ({ ...t, items: byTactic.get(t.name) ?? [], quiet: quietBy.get(t.name) ?? [] })),
      other: [...byTactic.entries()].filter(([k]) => !known.has(k)).flatMap(([, v]) => v),
      max: Math.max(1, ...rows.map((r) => r.alerts)),
    };
  }, [rows, quiet, showCoverage]);
  const covered = columns.filter((c) => c.items.length).length;
  const cell = (r: MitreRow) => {
    const c = SEV_COLOR[r.worstSeverity] || SEV_COLOR.INFO;
    return (
      <button key={`${r.technique}-${r.ruleId}`} onClick={() => setSel(r)} className="block w-full rounded border px-2 py-1.5 text-left hover:brightness-125" style={{ borderColor: c + '66', background: `${c}${Math.round(18 + (r.alerts / max) * 60).toString(16).padStart(2, '0')}` }}>
        <div className="flex items-center justify-between gap-1 text-[11px]"><b className="font-mono">{r.technique}</b><span>{r.alerts}</span></div>
        <div className="truncate text-[11px] text-slate-300">{techniqueName(r.technique ?? '')}</div>
        <div className="truncate text-[10px] text-slate-500">{r.ruleId}</div>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <PageTitle title="MITRE ATT&CK mapping" sub={`${covered} of ${TACTICS.length} tactics fired in this window; ${coveredTactics.size} have at least one detection rule. Shade = alert volume, colour = worst severity, dashed = rule exists but has not fired.`}>
        <label className="flex items-center gap-1 text-xs text-slate-400"><input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />Show rule coverage</label>
        <Seg value={hours} options={R} onChange={setHours} /></PageTitle>
      <Panel title="Enterprise matrix" sub={cov.error ? 'Rule coverage unavailable' : undefined} q={q} h="auto" empty={false}>
        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[1400px] grid-cols-14 gap-2" style={{ gridTemplateColumns: `repeat(${TACTICS.length}, minmax(0, 1fr))` }}>
            {columns.map((c) => (
              <div key={c.id} className="space-y-1.5">
                <div className={`rounded px-2 py-1.5 text-center ${c.items.length ? 'bg-accent/15 text-accent' : c.quiet.length ? 'bg-panel2 text-slate-300' : 'bg-panel2 text-slate-500'}`}><div className="text-[11px] font-medium leading-tight">{c.name}</div><div className="font-mono text-[10px] opacity-70">{c.id}</div></div>
                {c.items.length === 0 && c.quiet.length === 0 && <div className="rounded border border-dashed border-line px-2 py-3 text-center text-[10px] text-slate-600">{showCoverage ? 'no detection rule' : 'no detections'}</div>}
                {c.items.map(cell)}
                {c.quiet.map((r) => (
                  <div key={`q-${r.ruleId}`} title={r.trigger} className="rounded border border-dashed border-slate-600/60 px-2 py-1.5 text-left">
                    <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400"><b className="font-mono">{r.technique}</b><span>0</span></div>
                    <div className="truncate text-[11px] text-slate-400">{techniqueName(r.technique)}</div>
                    <div className="truncate text-[10px] text-slate-600">{r.ruleId} · quiet</div>
                  </div>))}
              </div>))}
          </div>
        </div>
        {other.length > 0 && <div className="mt-3 border-t border-line pt-2"><div className="mb-1 text-xs text-slate-400">Other / unmapped tactics</div><div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">{other.map(cell)}</div></div>}
        {!q.loading && rows.length === 0 && <p className="mt-3 text-center text-xs text-slate-500">No alerts with a mapped technique in this window.</p>}
      </Panel>
      {sel && (
        <Modal title={`${sel.technique} · ${techniqueName(sel.technique ?? '')}`} onClose={() => setSel(null)}>
          <dl className="space-y-2 text-sm">
            <div className="flex items-center gap-2"><SeverityBadge value={sel.worstSeverity} /><span className="text-slate-400">worst severity</span></div>
            <div>Tactic: <b>{sel.tactic}</b></div><div>Detection rule: <b>{sel.ruleId}</b></div><div>Alerts in window: <b>{sel.alerts}</b></div><div>Last seen: <b>{ago(sel.lastSeenAt)}</b></div>
            <button className="btn" onClick={() => router.push(`/alerts${qs({ ruleId: sel.ruleId })}`)}>Open alerts for this rule</button>
            <a className="btn2 ml-2 inline-block" target="_blank" rel="noopener noreferrer" href={`https://attack.mitre.org/techniques/${(sel.technique ?? '').replace('.', '/')}/`}>MITRE reference</a>
          </dl>
        </Modal>)}
    </div>
  );
}
