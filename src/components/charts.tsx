'use client';
import { ReactNode } from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { formatBucket } from '@/lib/time';
import { SEV_COLOR } from './ui';

export const AX = { fill: '#7f8fb0', fontSize: 11 };
export const GRID = '#142038';
export const SEV_ORDER = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const PALETTE = ['#4cc2ff', '#8b8cf8', '#34d399', '#f59e0b', '#f472b6', '#22d3ee', '#a3e635', '#fb7185', '#94a3b8', '#c084fc'];

interface TipRow { name?: string; value?: number | string; color?: string; dataKey?: string }
export function ChartTip({ active, payload, label, fmtValue, fmtLabel }: { active?: boolean; payload?: TipRow[]; label?: string | number; fmtValue?: (v: number, key: string) => string; fmtLabel?: (l: string | number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-[#0a1226]/95 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur">
      {label !== undefined && <div className="mb-1 text-slate-400">{fmtLabel ? fmtLabel(label) : label}</div>}
      {payload.filter((p) => p.value !== undefined).map((p, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name ?? p.dataKey}</span>
          <b className="text-slate-50">{typeof p.value === 'number' ? (fmtValue ? fmtValue(p.value, String(p.dataKey)) : p.value.toLocaleString()) : p.value}</b>
        </div>
      ))}
    </div>
  );
}

export const bucketLabel = (iso: string | number, bucket: 'hour' | 'day' | 'minute') => formatBucket(iso, bucket);

/** Pivots [{bucket, severity, count}] rows into one row per bucket with a column per severity. */
export function pivotSeverity(rows: { bucket: string; severity: string; count: number }[], bucket: 'hour' | 'day') {
  const m = new Map<string, Record<string, number | string>>();
  for (const r of rows) {
    const row = m.get(r.bucket) ?? { ts: r.bucket, t: bucketLabel(r.bucket, bucket), INFO: 0, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    row[r.severity] = r.count;
    m.set(r.bucket, row);
  }
  return [...m.values()].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}

export function Spark({ data, k, color = '#4cc2ff' }: { data: Record<string, number | string>[]; k: string; color?: string }) {
  if (data.length < 2) return null;
  return <ResponsiveContainer><AreaChart data={data}><Area type="monotone" dataKey={k} stroke={color} strokeWidth={1.5} fill={color} fillOpacity={0.15} dot={false} isAnimationActive={false} /></AreaChart></ResponsiveContainer>;
}

export function SeverityLegend({ counts }: { counts?: Record<string, number> }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">{[...SEV_ORDER].reverse().map((s) => <span key={s} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: SEV_COLOR[s] }} />{s}{counts && <b className="text-slate-200">{counts[s] ?? 0}</b>}</span>)}</div>;
}

export const Gradient = ({ id, color }: { id: string; color: string }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.5} /><stop offset="100%" stopColor={color} stopOpacity={0.02} /></linearGradient>
);

/** Horizontal list bar used for ranked lists (top IPs, ports, users): clickable rows with proportional fill. */
export function RankBars({ rows, color = '#4cc2ff', onPick, mono, fmtValue }: { rows: { label: string; value: number; extra?: ReactNode }[]; color?: string; onPick?: (label: string) => void; mono?: boolean; fmtValue?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="h-full space-y-1 overflow-auto pr-1">
      {rows.map((r) => (
        <li key={r.label}>
          <button disabled={!onPick} onClick={() => onPick?.(r.label)} className="group relative block w-full overflow-hidden rounded text-left enabled:hover:bg-line/50">
            <span className="absolute inset-y-0 left-0 rounded-sm opacity-25" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
            <span className="relative flex items-center justify-between gap-2 px-2 py-1 text-xs">
              <span className={`truncate ${mono ? 'font-mono' : ''}`}>{r.label}</span>
              <span className="flex shrink-0 items-center gap-2">{r.extra}<b className="text-slate-100">{fmtValue ? fmtValue(r.value) : r.value.toLocaleString()}</b></span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
