'use client';
import { Component, ReactNode, useEffect } from 'react';
import type { Query } from '@/lib/hooks';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

const sev: Record<string, string> = {
  CRITICAL: 'bg-red-500/15 text-red-300 border-red-500/40',
  HIGH: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  MEDIUM: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40',
  LOW: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  INFO: 'bg-slate-500/15 text-slate-300 border-slate-500/40',
};
export const SEV_COLOR: Record<string, string> = { CRITICAL: '#ef4444', HIGH: '#f97316', MEDIUM: '#eab308', LOW: '#38bdf8', INFO: '#64748b' };

export function SeverityBadge({ value }: { value: string }) {
  return <span className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium ${sev[value] || sev.INFO}`}>{value}</span>;
}
export function StatusBadge({ value }: { value: string }) {
  return <span className="inline-block rounded border border-line bg-bg px-1.5 py-0.5 text-[11px] text-slate-300">{value.replace(/_/g, ' ')}</span>;
}
export function Err({ msg }: { msg: string }) {
  return msg ? <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">{msg}</div> : null;
}
export function Spinner() { return <div className="p-6 text-sm text-slate-400">Loading…</div>; }
export function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div><h1 className="text-lg font-semibold tracking-tight text-slate-50">{title}</h1>{sub && <p className="text-xs text-slate-400">{sub}</p>}</div>
      <div className="no-print flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
export const fmt = (d?: string | null) => formatDateTime(d);
export const fmtNum = (n: number | null | undefined) => (n == null ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString());
export const fmtBytes = (n: number | null | undefined) => {
  if (n == null) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
};
export const ago = (d?: string | null) => formatRelativeTime(d);

export function Pager({ meta, onPage }: { meta: { page: number; totalPages: number; total: number }; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between px-3 py-2.5 text-xs text-slate-400">
      <span>{meta.total.toLocaleString()} total</span>
      <div className="flex items-center gap-2">
        <button className="btn2" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Prev</button>
        <span>Page {meta.page} / {Math.max(meta.totalPages, 1)}</span>
        <button className="btn2" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Next</button>
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`card max-h-[90vh] w-full overflow-auto !p-4 ${wide ? 'max-w-3xl' : 'max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2><button aria-label="Close" onClick={onClose} className="text-slate-400 hover:text-slate-100">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map((o) => <button key={String(o.v)} data-on={o.v === value} onClick={() => onChange(o.v)}>{o.l}</button>)}</div>;
}

export const RANGES = [
  { v: 1, l: '1h' }, { v: 24, l: '24h' }, { v: 168, l: '7d' }, { v: 720, l: '30d' },
];

/** A dashboard tile: title bar, loading skeleton, inline error with retry, and an empty state. */
export function Panel({ title, sub, right, q, empty, emptyText = 'No data in this window', h = 240, className = '', children }: {
  title: string; sub?: string; right?: ReactNode; q?: Query<unknown>; empty?: boolean; emptyText?: string; h?: number | 'auto'; className?: string; children: ReactNode;
}) {
  const first = q && q.loading && !q.data;
  const failed = q && q.error && !q.data;
  return (
    <section className={`card flex min-w-0 flex-col ${className}`} aria-label={title}>
      <header className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="truncate text-[13px] font-medium text-slate-200">{title}</h2>{sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}</div>
        <div className="no-print flex shrink-0 items-center gap-2">{right}</div>
      </header>
      <div style={h === 'auto' ? undefined : { height: h }} className="min-h-0 flex-1">
        {first ? <div className="skeleton h-full w-full rounded" /> :
          failed ? <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-red-300"><span>{q!.error}</span><button className="btn2" onClick={q!.reload}>Retry</button></div> :
          empty ? <div className="flex h-full items-center justify-center text-xs text-slate-500">{emptyText}</div> : children}
      </div>
    </section>
  );
}

export function Kpi({ label, value, sub, color, spark, onClick }: { label: string; value: ReactNode; sub?: ReactNode; color?: string; spark?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`card relative min-w-0 overflow-hidden text-left ${onClick ? 'hover:border-slate-500' : ''}`}>
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold leading-tight" style={color ? { color } : undefined}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-slate-500">{sub}</div>}
      {spark && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 opacity-70">{spark}</div>}
    </Tag>
  );
}

export function Empty({ text }: { text: string }) { return <div className="p-6 text-center text-sm text-slate-500">{text}</div>; }

export class ErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div role="alert" className="card space-y-2 text-sm">
        <div className="font-medium text-red-300">This view failed to render.</div>
        <div className="text-xs text-slate-400">{this.state.err.message}</div>
        <button className="btn2" onClick={() => this.setState({ err: null })}>Try again</button>
      </div>
    );
  }
}
