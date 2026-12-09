'use client';
import { useState } from 'react';
import { api, dur, Overview, Resp, Detection, MitreRow, qs, BreakdownResp } from '@/lib/api';
import { Err, fmt, fmtNum, Kpi, PageTitle, SeverityBadge, Seg } from '@/components/ui';
import { SEV_ORDER, RankBars } from '@/components/charts';

interface Report {
  generatedAt: string; windowHours: number; overview: Overview; response: Resp; detections: Detection[];
  topSources: { sourceIp: string | null; events: number }[]; breakdown: BreakdownResp; mitre: MitreRow[]; topDestinations: { destinationIp: string; events: number; bytes: number }[];
}
const R = [{ v: 24, l: 'Last 24h' }, { v: 168, l: 'Last 7 days' }, { v: 720, l: 'Last 30 days' }, { v: 2160, l: 'Last 90 days' }];
const csvCell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

function download(name: string, mime: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [hours, setHours] = useState(168);
  const [rep, setRep] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true); setError('');
    try { setRep(await api<Report>(`/reports/summary${qs({ hours })}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not generate report'); } finally { setBusy(false); }
  }
  function exportCsv() {
    if (!rep) return;
    const lines: (string | number)[][] = [['section', 'name', 'value', 'detail']];
    lines.push(['summary', 'events', rep.overview.events, ''], ['summary', 'open_incidents', rep.overview.openIncidents, ''], ['summary', 'overdue_incidents', rep.overview.overdueIncidents, '']);
    Object.entries(rep.overview.alertsBySeverity).forEach(([k, v]) => lines.push(['alerts_by_severity', k, v, '']));
    rep.detections.forEach((d) => lines.push(['detection', d.ruleId, d.alerts, `${d.mitreTactic ?? ''} ${d.mitreTechnique ?? ''}`.trim()]));
    rep.topSources.forEach((s) => lines.push(['top_source_ip', s.sourceIp ?? 'unknown', s.events, '']));
    rep.topDestinations.forEach((d) => lines.push(['top_destination', d.destinationIp, d.events, `${d.bytes} bytes`]));
    download(`soc-report-${rep.windowHours}h.csv`, 'text/csv', lines.map((l) => l.map(csvCell).join(',')).join('\n'));
  }
  const ov = rep?.overview;
  const totalAlerts = ov ? Object.values(ov.alertsBySeverity).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="space-y-3">
      <PageTitle title="Reports" sub="Generate a snapshot from live data. Each generation is recorded in the audit log.">
        <Seg value={hours} options={R} onChange={setHours} />
        <button className="btn" onClick={generate} disabled={busy}>{busy ? 'Generating…' : 'Generate report'}</button>
        {rep && <><button className="btn2" onClick={() => window.print()}>Print / save PDF</button><button className="btn2" onClick={exportCsv}>CSV</button><button className="btn2" onClick={() => download(`soc-report-${rep.windowHours}h.json`, 'application/json', JSON.stringify(rep, null, 2))}>JSON</button></>}
      </PageTitle>
      <Err msg={error} />
      {!rep && !busy && <div className="card text-sm text-slate-400">Choose a period and generate a report to see executive metrics, detections, ATT&CK coverage and top talkers.</div>}
      {rep && ov && (
        <div className="space-y-3">
          <div className="card"><h2 className="text-base font-semibold">Security operations report</h2><p className="text-xs text-slate-400">Period: last {rep.windowHours} hours · generated {fmt(rep.generatedAt)}</p></div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Kpi label="Events" value={fmtNum(ov.events)} /><Kpi label="Alerts" value={fmtNum(totalAlerts)} /><Kpi label="Critical" value={ov.alertsBySeverity['CRITICAL'] || 0} color="#ef4444" />
            <Kpi label="Active incidents" value={ov.openIncidents} sub={`${ov.overdueIncidents} overdue`} /><Kpi label="MTTA" value={dur(rep.response.alertMeanTimeToAcknowledgeSeconds)} /><Kpi label="MTTR" value={dur(rep.response.incidentMeanTimeToResolveSeconds)} sub={rep.response.slaComplianceRate == null ? 'SLA —' : `SLA ${Math.round(rep.response.slaComplianceRate * 100)}%`} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="card"><h3 className="mb-2 text-[13px] font-medium">Alerts by severity</h3><table className="w-full"><tbody>{[...SEV_ORDER].reverse().map((s) => <tr key={s} className="border-t border-line/50 first:border-0"><td className="td"><SeverityBadge value={s} /></td><td className="td text-right">{ov.alertsBySeverity[s] || 0}</td></tr>)}</tbody></table></div>
            <div className="card"><h3 className="mb-2 text-[13px] font-medium">Detections by rule</h3><table className="w-full"><thead><tr><th className="th">Rule</th><th className="th">ATT&CK</th><th className="th text-right">Alerts</th></tr></thead><tbody>{rep.detections.slice(0, 10).map((d, i) => <tr key={i} className="border-t border-line/50"><td className="td">{d.ruleId}</td><td className="td text-xs text-slate-400">{d.mitreTechnique || '—'}</td><td className="td text-right">{d.alerts}</td></tr>)}{rep.detections.length === 0 && <tr><td className="td text-slate-500" colSpan={3}>No detections</td></tr>}</tbody></table></div>
            <div className="card"><h3 className="mb-2 text-[13px] font-medium">Top source IPs</h3><div className="h-48"><RankBars mono rows={rep.topSources.map((s) => ({ label: s.sourceIp || 'unknown', value: s.events }))} fmtValue={fmtNum} /></div></div>
            <div className="card"><h3 className="mb-2 text-[13px] font-medium">Event types</h3><div className="h-48"><RankBars color="#34d399" rows={rep.breakdown.byType.slice(0, 8).map((t) => ({ label: t.name, value: t.value }))} fmtValue={fmtNum} /></div></div>
          </div>
        </div>)}
    </div>
  );
}
