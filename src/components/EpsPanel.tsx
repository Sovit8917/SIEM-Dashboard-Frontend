'use client';
import { useMemo, useState } from 'react';
import { Area, Bar, BarChart, Brush, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EpsResp, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useRealtime } from '@/lib/realtime';
import { formatHourBucket, formatTime, parseDate } from '@/lib/time';
import { fmtNum, Kpi, Panel, Seg } from '@/components/ui';
import { AX, bucketLabel, ChartTip, Gradient, GRID, PALETTE, RankBars } from '@/components/charts';

const WINDOWS = [{ v: 15, l: '15m' }, { v: 60, l: '1h' }, { v: 360, l: '6h' }, { v: 1440, l: '24h' }];
const secs = (s: number | null | undefined) => (s == null ? '—' : s < 1 ? '<1s' : s < 60 ? `${s.toFixed(1)}s` : s < 3600 ? `${(s / 60).toFixed(1)}m` : `${(s / 3600).toFixed(1)}h`);
const eps = (n: number | null | undefined) => (n == null ? '—' : n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));

/**
 * Ingestion rate analytics. Every number is derived from the arrival time (receivedAt) of stored events:
 * the minute in progress is divided by the seconds elapsed, the busiest second comes from per-second counts,
 * and ingestion lag is the gap between an event's own timestamp and when the pipeline received it.
 */
export default function EpsPanel() {
  const [minutes, setMinutes] = useState(60);
  const [show, setShow] = useState({ avg: true, peak: true });
  const [pick, setPick] = useState<number | null>(null);
  const { stats } = useRealtime();
  const q = useApi<EpsResp>(`/analytics/eps${qs({ minutes })}`, { refreshMs: 15000 });
  const d = q.data;

  const rows = useMemo(() => (d?.points ?? []).map((p, i) => ({ ...p, i, t: bucketLabel(p.bucket, 'minute'), peakSecondEps: p.peakSecondEps ?? 0 })), [d]);
  const picked = pick != null ? rows[pick] : null;
  const liveNow = stats?.epsLast10s ?? (d?.current?.eps10s ?? null);
  const live60 = stats?.epsLast60s ?? (d?.current?.eps60s ?? null);
  const empty = !d || d.totalEvents === 0;
  const lag = d?.ingestLagSeconds;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">Events per second by arrival time, from stored events. The minute in progress is rated over the seconds elapsed so far.</p>
        <Seg value={minutes} options={WINDOWS} onChange={(v) => { setMinutes(v); setPick(null); }} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Now · 10 s" color="#4cc2ff" value={eps(liveNow)} sub="trailing 10 seconds" />
        <Kpi label="Now · 60 s" value={eps(live60)} sub="trailing minute" />
        <Kpi label="Window average" value={eps(d?.averageEps)} sub={d ? `${fmtNum(d.totalEvents)} events over ${secs(d.observedSeconds)}` : ''} />
        <Kpi label="p95 minute rate" value={eps(d?.percentiles?.p95)} sub={d?.percentiles ? `median ${eps(d.percentiles.p50)} · p99 ${eps(d.percentiles.p99)}` : ''} />
        <Kpi label="Busiest second" color="#f59e0b" value={d?.peakSecondEps ?? '—'} sub={d?.peakSecondAt ? formatTime(d.peakSecondAt) : 'no events'} />
        <Kpi label="Ingest lag p95" value={secs(lag?.p95)} sub={lag ? `median ${secs(lag.median)} · last ${lag.windowMinutes}m` : ''} />
      </div>

      <Panel title="Events per second" q={q} empty={empty} emptyText="No events were received in this window" h={320}
        sub={picked ? `${picked.t} · ${picked.count.toLocaleString()} events · ${picked.activeSeconds ?? 0} active seconds${picked.partial ? ' · minute in progress' : ''}` : 'Click the chart to inspect a minute; drag the handles below to zoom'}
        right={<div className="flex items-center gap-3 text-[11px] text-slate-400">
          <label className="flex items-center gap-1"><input type="checkbox" checked={show.avg} onChange={() => setShow((s) => ({ ...s, avg: !s.avg }))} />Minute rate</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={show.peak} onChange={() => setShow((s) => ({ ...s, peak: !s.peak }))} />Busiest second</label>
        </div>}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ left: -10, right: 6 }} onClick={(e) => { const i = e?.activeTooltipIndex; if (typeof i === 'number') setPick(i === pick ? null : i); }}>
            <defs><Gradient id="epsA" color="#4cc2ff" /></defs>
            <CartesianGrid stroke={GRID} vertical={false} /><XAxis dataKey="t" tick={AX} minTickGap={36} /><YAxis tick={AX} />
            <Tooltip content={<ChartTip fmtValue={(v) => `${v} EPS`} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
            {show.avg && <Area type="monotone" dataKey="eps" name="Minute rate" stroke="#4cc2ff" strokeWidth={1.8} fill="url(#epsA)" isAnimationActive={false} />}
            {show.peak && <Line type="monotone" dataKey="peakSecondEps" name="Busiest second" stroke="#f59e0b" strokeWidth={1.3} dot={false} isAnimationActive={false} />}
            {rows.length > 30 && <Brush dataKey="t" height={18} stroke="#26407a" fill="#0a1226" travellerWidth={8} />}
          </ComposedChart>
        </ResponsiveContainer>
      </Panel>

      <div className="grid gap-3 xl:grid-cols-3">
        <Panel title="Ingestion by log source" sub="Share of events received in the window" q={q} empty={!d?.bySource?.length} h={250}>
          <RankBars color="#34d399" fmtValue={fmtNum} rows={(d?.bySource ?? []).map((s) => ({ label: s.name, value: s.events, extra: <span className="text-slate-500">{eps(s.eps)} EPS · {Math.round(s.share * 100)}%</span> }))} />
        </Panel>
        <Panel title="Ingestion by event type" q={q} empty={!d?.byType?.length} h={250}>
          <ResponsiveContainer><BarChart data={d?.byType ?? []} layout="vertical" margin={{ left: 30 }}>
            <CartesianGrid stroke={GRID} horizontal={false} /><XAxis type="number" tick={AX} /><YAxis type="category" dataKey="name" tick={AX} width={110} />
            <Tooltip content={<ChartTip fmtValue={(v, k) => (k === 'eps' ? `${v} EPS` : v.toLocaleString())} />} />
            <Bar dataKey="events" name="Events" fill={PALETTE[1]} radius={[0, 3, 3, 0]} isAnimationActive={false} />
          </BarChart></ResponsiveContainer>
        </Panel>
        <Panel title="Pipeline timing" sub="Event timestamp to arrival" q={q} empty={!lag || lag.samples === 0} emptyText="No events to measure" h={250}>
          <dl className="divide-y divide-line/50 text-xs">
            {[['Median lag', secs(lag?.median)], ['p95 lag', secs(lag?.p95)], ['Worst lag', secs(lag?.max)], ['Events measured', (lag?.samples ?? 0).toLocaleString()], ['Active minutes', `${d?.activeMinutes ?? 0} of ${d?.minutes ?? 0}`]].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5"><dt className="text-slate-500">{k}</dt><dd className="text-slate-100">{v}</dd></div>))}
          </dl>
          <p className="mt-2 text-[11px] text-slate-500">Lag compares each event&apos;s own timestamp with when it arrived. Sources that batch, buffer or back-fill old logs will show higher lag; it is not a measure of API speed.</p>
        </Panel>
      </div>

      {minutes >= 60 && !empty && <MinuteHeat rows={rows} />}
    </div>
  );
}

/** One cell per minute, one row per clock hour: shows when ingestion happens, not just how much. */
function MinuteHeat({ rows }: { rows: { bucket: string; eps: number; count: number }[] }) {
  const { hours, max } = useMemo(() => {
    const m = new Map<string, { label: string; cells: (null | { eps: number; count: number; at: string })[] }>();
    for (const r of rows) {
      const d = parseDate(r.bucket);
      if (!d) continue;
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
      const row = m.get(key) ?? { label: formatHourBucket(d), cells: Array(60).fill(null) };
      row.cells[d.getMinutes()] = { eps: r.eps, count: r.count, at: r.bucket };
      m.set(key, row);
    }
    return { hours: [...m.values()], max: Math.max(0.0001, ...rows.map((r) => r.eps)) };
  }, [rows]);
  return (
    <Panel title="Ingestion rhythm" sub="Each cell is one minute; brighter means more events per second" h="auto">
      <div className="overflow-x-auto">
        <div className="min-w-[640px] space-y-[2px]">
          {hours.map((h) => (
            <div key={h.label} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-right text-[10px] text-slate-500">{h.label}</span>
              <div className="grid flex-1 grid-cols-[repeat(60,minmax(0,1fr))] gap-[1px]">
                {h.cells.map((c, i) => (
                  <i key={i} title={c ? `${formatTime(c.at, { includeSeconds: false })} · ${c.eps} EPS · ${c.count.toLocaleString()} events` : 'outside window'}
                    className="block h-3 rounded-[1px]" style={{ background: c ? (c.count ? `rgba(76,194,255,${(0.15 + 0.85 * Math.sqrt(c.eps / max)).toFixed(2)})` : '#0d1730') : 'transparent' }} />))}
              </div>
            </div>))}
        </div>
      </div>
    </Panel>
  );
}
