'use client';
import { useMemo, useState } from 'react';
import { CountryRow, GeoResp, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { countryName, flag } from '@/lib/geo';
import { COUNTRY_NAMES } from '@/lib/countryPaths';
import { fmtBytes, fmtNum, Kpi, Panel, Seg } from '@/components/ui';
import WorldMap from '@/components/WorldMap';

type SortKey = 'events' | 'ips' | 'alerts' | 'failedLogins' | 'highSeverity' | 'blocked' | 'bytes';
const COLS: { k: SortKey; l: string; fmt?: (n: number) => string }[] = [
  { k: 'events', l: 'Events' }, { k: 'ips', l: 'IPs' }, { k: 'alerts', l: 'Alerts' }, { k: 'failedLogins', l: 'Failed logins' },
  { k: 'highSeverity', l: 'High / critical' }, { k: 'blocked', l: 'Blocked' }, { k: 'bytes', l: 'Data out', fmt: fmtBytes },
];
const label = (cc: string) => `${flag(cc)} ${COUNTRY_NAMES[cc] ?? countryName(cc)}`;

/** Country-level geography for the analytics page: the same genuine geolocation data as the threat map, as a sortable table plus heatmap. */
export default function GeoTab({ hours }: { hours: number }) {
  const [dir, setDir] = useState<'source' | 'destination'>('source');
  const [sort, setSort] = useState<SortKey>('events');
  const [sel, setSel] = useState<string | null>(null);
  const q = useApi<GeoResp>(`/analytics/geo${qs({ hours, direction: dir })}`, { refreshMs: 60000 });
  const rows = useMemo(() => [...(q.data?.data ?? [])].sort((a, b) => Number(b[sort] ?? 0) - Number(a[sort] ?? 0)), [q.data, sort]);
  const heat = useMemo(() => Object.fromEntries(rows.map((r: CountryRow) => [r.country, Number(r[sort] ?? 0)]).filter(([, v]) => (v as number) > 0)) as Record<string, number>, [rows, sort]);
  const d = q.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">Countries come from cached IP geolocation and reputation lookups. Private addresses have no country and are counted as unplaced.</p>
        <Seg value={dir} options={[{ v: 'source', l: 'Traffic from' }, { v: 'destination', l: 'Traffic to' }]} onChange={(v) => { setDir(v); setSel(null); }} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Countries" value={d ? rows.length : '—'} />
        <Kpi label="Events placed" value={fmtNum(d?.locatedEvents)} sub={d?.coverage != null ? `${Math.round(d.coverage * 100)}% of events with an IP` : ''} />
        <Kpi label="Events not placed" value={fmtNum(d?.unplacedEvents)} sub="private or not yet geolocated" />
        <Kpi label="Distinct IPs" value={fmtNum(d?.distinctIps)} />
      </div>
      <div className="grid gap-3 xl:grid-cols-5">
        <Panel className="xl:col-span-3" title="Country heatmap" sub={`Shaded by ${COLS.find((c) => c.k === sort)!.l.toLowerCase()} · click a country to highlight its row`} q={q} empty={rows.length === 0} emptyText="No geolocated traffic in this window" h={380}>
          <WorldMap points={[]} hideSources heat={heat} heatLabel={COLS.find((c) => c.k === sort)!.l.toLowerCase()} selectedCountry={sel} onCountry={setSel} />
        </Panel>
        <section className="card !p-0 xl:col-span-2" aria-label="Countries">
          <div className="max-h-[428px] overflow-auto">
            <table className="w-full min-w-[520px]">
              <thead className="sticky top-0 bg-panel"><tr><th className="th">Country</th>{COLS.map((c) => <th key={c.k} className="th text-right"><button className={sort === c.k ? 'text-accent' : 'hover:text-slate-100'} onClick={() => setSort(c.k)}>{c.l}{sort === c.k ? ' ↓' : ''}</button></th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.country} onClick={() => setSel(r.country === sel ? null : r.country)} className={`cursor-pointer border-t border-line/50 hover:bg-line/40 ${sel === r.country ? 'bg-accent/10' : ''}`}>
                    <td className="td whitespace-nowrap text-xs">{label(r.country)}</td>
                    {COLS.map((c) => <td key={c.k} className="td text-right text-xs">{Number(r[c.k] ?? 0) ? (c.fmt ?? fmtNum)(Number(r[c.k])) : '—'}</td>)}
                  </tr>))}
                {rows.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>Nothing to show.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
