'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DestPoint, GeoFlowsResp, GeoMapResp, GeoPoint, GeoResp, placeLabel, qs, SEVERITIES } from '@/lib/api';
import { useApi, useInitialParams } from '@/lib/hooks';
import { countryName, flag } from '@/lib/geo';
import { COUNTRY_NAMES } from '@/lib/countryPaths';
import { ago, fmtBytes, fmtNum, Kpi, PageTitle, Panel, SEV_COLOR, Seg } from '@/components/ui';
import { RankBars } from '@/components/charts';
import WorldMap from '@/components/WorldMap';

const R = [{ v: 1, l: '1h' }, { v: 24, l: '24h' }, { v: 168, l: '7d' }, { v: 720, l: '30d' }];
const rank = (s: string) => SEVERITIES.indexOf(s as (typeof SEVERITIES)[number]);
const METRICS = {
  events: { label: 'events', color: '#f97316' },
  failedLogins: { label: 'failed logins', color: '#ef4444' },
  highSeverity: { label: 'high / critical events', color: '#f43f5e' },
  blocked: { label: 'blocked events', color: '#a78bfa' },
  alerts: { label: 'alerts', color: '#eab308' },
  ips: { label: 'distinct IPs', color: '#38bdf8' },
} as const;
type Metric = keyof typeof METRICS;
const name = (cc: string) => COUNTRY_NAMES[cc] ?? countryName(cc);

export default function ThreatMapPage() {
  const [hours, setHours] = useState(24);
  const [minSev, setMinSev] = useState('INFO');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [layers, setLayers] = useState({ heat: true, sources: true, destinations: true, flows: true });
  const [heatDir, setHeatDir] = useState<'source' | 'destination'>('source');
  const [metric, setMetric] = useState<Metric>('events');
  const [filter, setFilter] = useState('');
  const [selIp, setSelIp] = useState<string | null>(null);
  const [selDest, setSelDest] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [poll, setPoll] = useState(60000);
  useInitialParams(['ip'], (v) => setSelIp(v.ip));

  const live = { refreshMs: poll, live: ['logs:ingested', 'alert:new'] };
  const q = useApi<GeoMapResp>(`/analytics/geo-map${qs({ hours, limit: 300 })}`, live);
  const fl = useApi<GeoFlowsResp>(layers.flows || layers.destinations ? `/analytics/geo-flows${qs({ hours, limit: 120 })}` : null, live);
  const cg = useApi<GeoResp>(`/analytics/geo${qs({ hours, direction: heatDir })}`, live);
  const st = q.data?.stats;
  const pending = (st?.pending ?? 0) + (fl.data?.stats.pending ?? 0);
  // While the server is still resolving IPs, refresh quickly so new locations appear without a manual reload.
  useEffect(() => { setPoll(pending ? 5000 : 60000); }, [pending]);
  useEffect(() => { if (heatDir === 'destination' && metric === 'alerts') setMetric('events'); }, [heatDir, metric]);

  const all = q.data?.points ?? [];
  const points = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return all.filter((p) => rank(p.worstSeverity) >= rank(minSev) && (!alertsOnly || p.alerts > 0) && (!country || p.countryCode === country) &&
      (!f || [p.ip, p.city, p.country, p.countryCode, p.asn, p.org].some((x) => x?.toLowerCase().includes(f))));
  }, [all, minSev, alertsOnly, filter, country]);
  const mapPoints = useMemo(() => all.filter((p) => rank(p.worstSeverity) >= rank(minSev) && (!alertsOnly || p.alerts > 0)), [all, minSev, alertsOnly]);
  const selected = useMemo(() => all.find((p) => p.ip === selIp) ?? null, [all, selIp]);
  const dests = fl.data?.destinations ?? [];
  const selectedDest = useMemo(() => dests.find((d) => d.ip === selDest) ?? null, [dests, selDest]);

  const rows = cg.data?.data ?? [];
  const value = (r: (typeof rows)[number]) => (metric === 'ips' ? r.ips : Number(r[metric] ?? 0));
  const heat = useMemo(() => Object.fromEntries(rows.map((r) => [r.country, metric === 'ips' ? r.ips : Number(r[metric] ?? 0)]).filter(([, v]) => (v as number) > 0)) as Record<string, number>, [rows, metric]);
  const ranked = useMemo(() => rows.map((r) => ({ ...r, v: value(r) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v), [rows, metric]); // eslint-disable-line react-hooks/exhaustive-deps
  const networks = useMemo(() => {
    const m = new Map<string, { label: string; events: number; ips: number }>();
    for (const p of points) {
      const key = p.asn ?? p.org;
      if (!key) continue;
      const cur = m.get(key) ?? { label: [p.asn, p.org].filter(Boolean).join(' · '), events: 0, ips: 0 };
      cur.events += p.events; cur.ips += 1;
      m.set(key, cur);
    }
    return [...m.values()].sort((a, b) => b.events - a.events).slice(0, 8);
  }, [points]);
  const alertCount = mapPoints.reduce((n, p) => n + p.alerts, 0);
  const flows = layers.flows ? fl.data?.flows ?? [] : [];
  const toggle = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));

  const onlyPrivate = !!st && st.publicIps === 0 && st.privateIps > 0;
  const noTraffic = !!st && st.distinctSourceIps === 0;
  const refresh = () => { q.reload(); fl.reload(); cg.reload(); };

  return (
    <div className="space-y-3">
      <PageTitle title="Global threat map" sub="Source and destination IPs from your own log events, placed by real IP geolocation. Nothing here is simulated.">
        <Seg value={hours} options={R} onChange={setHours} />
        <button className="btn2" onClick={refresh}>Refresh</button>
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Located source IPs" color="#4cc2ff" value={st ? st.located : '—'} sub={st ? `of ${st.publicIps} public IPs` : ''} />
        <Kpi label={heatDir === 'source' ? 'Source countries' : 'Destination countries'} value={cg.data ? rows.length : '—'} sub={cg.data?.coverage != null ? `${Math.round(cg.data.coverage * 100)}% of events placed` : 'country-level heatmap'} />
        <Kpi label="Destinations located" color={DEST} value={fl.data ? fl.data.stats.destinationsLocated : layers.flows || layers.destinations ? '—' : 'off'} sub="public destination IPs" />
        <Kpi label="Connections drawn" value={fl.data ? fl.data.stats.drawn : '—'} sub={fl.data ? `of ${fl.data.stats.pairs} top pairs · ${fl.data.stats.internalPairs} internal-only` : ''} />
        <Kpi label="Alerts from these IPs" color={alertCount ? SEV_COLOR.HIGH : undefined} value={st ? fmtNum(alertCount) : '—'} />
        <Kpi label={pending ? 'Resolving…' : 'Unplaceable'} color={pending ? '#eab308' : undefined} value={st ? (pending || st.unplaceable + (fl.data?.stats.unplaceable ?? 0)) : '—'} sub={pending ? 'looking up more IPs' : 'provider had no location'} />
      </div>

      {q.data && !q.data.enabled && <div role="status" className="rounded-md border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200">IP geolocation lookups are disabled on the server (GEOIP_ENABLED=false). Only locations cached earlier are shown.</div>}
      {onlyPrivate && <div role="status" className="rounded-md border border-line bg-panel2/60 px-3 py-2 text-xs text-slate-300">All {st!.privateIps} source IPs in this window are private or internal addresses (for example 10.x, 192.168.x or 127.x). They have no public location, so none are drawn. Public attacker IPs appear here as soon as they show up in your logs.</div>}
      {noTraffic && <div role="status" className="rounded-md border border-line bg-panel2/60 px-3 py-2 text-xs text-slate-300">No events with a source IP in this window.</div>}
      {fl.data && !fl.data.home && flows.length === 0 && fl.data.stats.unplacedPairs > 0 && <div role="status" className="rounded-md border border-line bg-panel2/60 px-3 py-2 text-xs text-slate-300">{fl.data.stats.unplacedPairs} connection(s) have a private source or destination. Set ORG_LOCATION_LAT / ORG_LOCATION_LON on the server to draw them to and from your own network.</div>}

      <div className="grid gap-3 xl:grid-cols-12">
        <Panel className="xl:col-span-8" title="Threat origins and destinations" q={q} empty={false} h={480}
          sub={q.data ? `${mapPoints.length} sources · ${dests.length} destinations · ${flows.length} connections · ${q.data.provider ? `geolocation via ${q.data.provider}` : 'cached locations only'} · scroll to zoom, drag to pan, click a country` : undefined}
          right={<div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <select aria-label="Minimum severity" className="inp !w-auto !py-0.5 text-xs" value={minSev} onChange={(e) => setMinSev(e.target.value)}>{SEVERITIES.map((s) => <option key={s} value={s}>{s}+</option>)}</select>
            <label className="flex items-center gap-1"><input type="checkbox" checked={alertsOnly} onChange={(e) => setAlertsOnly(e.target.checked)} />Alerts only</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={layers.heat} onChange={() => toggle('heat')} />Heatmap</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={layers.sources} onChange={() => toggle('sources')} />Sources</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={layers.destinations} onChange={() => toggle('destinations')} />Destinations</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={layers.flows} onChange={() => toggle('flows')} />Connections</label>
          </div>}>
          <WorldMap points={mapPoints} home={q.data?.home} hideSources={!layers.sources} selectedIp={selIp} onSelect={(p) => { setSelIp(p?.ip ?? null); if (p) setSelDest(null); }}
            heat={layers.heat ? heat : undefined} heatLabel={METRICS[metric].label} heatColor={METRICS[metric].color} selectedCountry={country} onCountry={setCountry}
            flows={flows} destinations={layers.destinations ? dests : undefined} selectedDest={selDest} onSelectDest={(d) => { setSelDest(d?.ip ?? null); if (d) setSelIp(null); }} />
        </Panel>

        <div className="space-y-3 xl:col-span-4">
          <Panel title={selected ? 'Selected source' : selectedDest ? 'Selected destination' : country ? `${flag(country)} ${name(country)}` : 'Country heatmap'}
            sub={selected || selectedDest ? undefined : country ? 'Located sources in this country' : `Top countries by ${METRICS[metric].label}`} h="auto"
            right={selected || selectedDest || country ? <button className="text-[11px] text-accent" onClick={() => { setSelIp(null); setSelDest(null); setCountry(null); }}>Clear</button> : undefined}>
            {selected ? <Detail p={selected} /> : selectedDest ? <DestDetail d={selectedDest} /> : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Seg value={heatDir} options={[{ v: 'source', l: 'From' }, { v: 'destination', l: 'To' }]} onChange={setHeatDir} />
                  <select aria-label="Heatmap metric" className="inp !w-auto !py-0.5 text-xs" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                    {(Object.keys(METRICS) as Metric[]).filter((m) => !(heatDir === 'destination' && m === 'alerts')).map((m) => <option key={m} value={m}>{METRICS[m].label}</option>)}
                  </select>
                </div>
                {ranked.length === 0 ? <div className="py-10 text-center text-xs text-slate-500">No located traffic with {METRICS[metric].label} in this window</div> :
                  <div className="h-[220px]"><RankBars color={METRICS[metric].color} fmtValue={fmtNum} onPick={(label) => { const hit = ranked.find((r) => `${flag(r.country)} ${name(r.country)}` === label); if (hit) setCountry(hit.country === country ? null : hit.country); }}
                    rows={ranked.slice(0, 12).map((c) => ({ label: `${flag(c.country)} ${name(c.country)}`, value: c.v, extra: c.alerts ? <span className="text-red-300">{c.alerts} alerts</span> : null }))} /></div>}
                {cg.data && <p className="text-[11px] text-slate-500">{fmtNum(cg.data.locatedEvents)} of {fmtNum(cg.data.totalEventsWithIp)} events with {heatDir === 'source' ? 'a source' : 'a destination'} IP could be placed in a country; the rest are private addresses or not yet geolocated.</p>}
              </div>
            )}
          </Panel>
          <Panel title="Top networks (ASN)" sub="Providers hosting the most traffic" h={190} empty={networks.length === 0} emptyText="No ASN data for located IPs">
            <RankBars color="#8b8cf8" fmtValue={fmtNum} rows={networks.map((n) => ({ label: n.label, value: n.events, extra: <span className="text-slate-500">{n.ips} IP{n.ips > 1 ? 's' : ''}</span> }))} />
          </Panel>
        </div>
      </div>

      {flows.length > 0 && (
        <section className="card !p-0" aria-label="Connections">
          <div className="border-b border-line px-3 py-2"><h2 className="text-[13px] font-medium text-slate-200">Busiest connections <span className="text-slate-500">({flows.length})</span></h2></div>
          <div className="max-h-[260px] overflow-auto">
            <table className="w-full min-w-[860px]">
              <thead className="sticky top-0 bg-panel"><tr><th className="th">Source</th><th className="th">Destination</th><th className="th">Direction</th><th className="th text-right">Events</th><th className="th text-right">Blocked</th><th className="th text-right">Data out</th><th className="th">Port</th><th className="th">Worst</th><th className="th">Last seen</th></tr></thead>
              <tbody>
                {flows.map((f, i) => (
                  <tr key={i} className="border-t border-line/50">
                    <td className="td text-xs"><span className="font-mono">{f.src.ip}</span><div className="text-slate-500">{f.src.isHome ? f.src.country : `${flag(f.src.countryCode ?? '')} ${f.src.country ?? ''}`}</div></td>
                    <td className="td text-xs"><span className="font-mono">{f.dst.ip}</span><div className="text-slate-500">{f.dst.isHome ? f.dst.country : `${flag(f.dst.countryCode ?? '')} ${f.dst.country ?? ''}`}</div></td>
                    <td className="td text-xs capitalize">{f.direction}</td>
                    <td className="td text-right">{f.events.toLocaleString()}</td><td className="td text-right">{f.blocked || '—'}</td><td className="td text-right">{f.bytes ? fmtBytes(f.bytes) : '—'}</td>
                    <td className="td text-xs">{f.topPort ?? '—'}</td>
                    <td className="td"><span className="inline-flex items-center gap-1.5 text-xs"><i className="h-2 w-2 rounded-full" style={{ background: SEV_COLOR[f.worstSeverity] }} />{f.worstSeverity}</span></td>
                    <td className="td whitespace-nowrap text-xs text-slate-400">{ago(f.lastSeen)}</td>
                  </tr>))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card !p-0" aria-label="Located source IPs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <h2 className="text-[13px] font-medium text-slate-200">Located source IPs <span className="text-slate-500">({points.length}{country ? ` in ${name(country)}` : ''})</span></h2>
          <input className="inp !w-64" aria-label="Filter locations" placeholder="Filter by IP, city, country, ASN…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <div className="max-h-[360px] overflow-auto">
          <table className="w-full min-w-[860px]">
            <thead className="sticky top-0 bg-panel"><tr><th className="th">IP</th><th className="th">Location</th><th className="th">Network</th><th className="th text-right">Events</th><th className="th text-right">Failed logins</th><th className="th text-right">Alerts</th><th className="th">Worst</th><th className="th">Last seen</th></tr></thead>
            <tbody>
              {points.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>Nothing to show for this filter.</td></tr>}
              {points.map((p) => (
                <tr key={p.ip} tabIndex={0} onClick={() => { setSelIp(p.ip); setSelDest(null); }} onKeyDown={(e) => { if (e.key === 'Enter') setSelIp(p.ip); }}
                  className={`cursor-pointer border-t border-line/50 hover:bg-line/40 ${selIp === p.ip ? 'bg-accent/10' : ''}`}>
                  <td className="td font-mono text-xs">{p.ip}</td>
                  <td className="td text-xs">{flag(p.countryCode ?? '')} {placeLabel(p)}</td>
                  <td className="td max-w-[220px] truncate text-xs text-slate-400" title={[p.asn, p.org].filter(Boolean).join(' · ')}>{[p.asn, p.org].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="td text-right">{p.events.toLocaleString()}</td>
                  <td className="td text-right">{p.failedLogins || '—'}</td>
                  <td className="td text-right">{p.alerts || '—'}</td>
                  <td className="td"><span className="inline-flex items-center gap-1.5 text-xs"><i className="h-2 w-2 rounded-full" style={{ background: SEV_COLOR[p.worstSeverity] }} />{p.worstSeverity}</span></td>
                  <td className="td whitespace-nowrap text-xs text-slate-400">{ago(p.lastSeen)}</td>
                </tr>))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-3 py-2 text-[11px] text-slate-500">IP geolocation is approximate: it places the network that owns the address, not a person or a building. VPNs, proxies, mobile carriers and cloud providers often resolve to a different city or country than the real operator. The heatmap covers every event whose address is already geolocated; the markers cover the 300 busiest source IPs.</p>
      </section>
    </div>
  );
}

const DEST = '#c084fc';
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-3 py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-100">{v}</dd></div>;

function Detail({ p }: { p: GeoPoint }) {
  return (
    <div className="space-y-3 text-xs">
      <div><div className="font-mono text-base text-slate-50">{p.ip}</div><div className="text-slate-300">{flag(p.countryCode ?? '')} {placeLabel(p)}</div></div>
      <dl className="divide-y divide-line/50 rounded border border-line/60 bg-bg/40 px-2.5">
        <Row k="Network" v={[p.asn, p.org].filter(Boolean).join(' · ') || '—'} />
        <Row k="Events" v={p.events.toLocaleString()} />
        <Row k="Failed logins" v={p.failedLogins.toLocaleString()} />
        <Row k="High / critical events" v={p.highSeverity.toLocaleString()} />
        <Row k="Alerts" v={p.alerts.toLocaleString()} />
        <Row k="Worst severity" v={<span style={{ color: SEV_COLOR[p.worstSeverity] }}>{p.worstSeverity}</span>} />
        <Row k="Last seen" v={ago(p.lastSeen)} />
        <Row k="Coordinates" v={`${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}`} />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link className="btn" href={`/ip-reputation${qs({ ip: p.ip })}`}>Investigate IP</Link>
        <Link className="btn2" href={`/logs${qs({ sourceIp: p.ip })}`}>View logs</Link>
        <Link className="btn2" href={`/alerts${qs({ sourceIp: p.ip })}`}>View alerts</Link>
      </div>
    </div>
  );
}

function DestDetail({ d }: { d: DestPoint }) {
  return (
    <div className="space-y-3 text-xs">
      <div><div className="font-mono text-base text-slate-50">{d.ip}</div><div className="text-slate-300">{flag(d.countryCode ?? '')} {placeLabel(d)}</div></div>
      <dl className="divide-y divide-line/50 rounded border border-line/60 bg-bg/40 px-2.5">
        <Row k="Network" v={[d.asn, d.org].filter(Boolean).join(' · ') || '—'} />
        <Row k="Events" v={d.events.toLocaleString()} />
        <Row k="Distinct sources" v={d.uniqueSources.toLocaleString()} />
        <Row k="Most used port" v={d.topPort ?? '—'} />
        <Row k="Data sent out" v={d.bytes ? fmtBytes(d.bytes) : '—'} />
        <Row k="Blocked" v={d.blocked.toLocaleString()} />
        <Row k="High / critical events" v={d.highSeverity.toLocaleString()} />
        <Row k="Last seen" v={ago(d.lastSeen)} />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link className="btn" href={`/ip-reputation${qs({ ip: d.ip })}`}>Investigate IP</Link>
        <Link className="btn2" href={`/logs${qs({ destinationIp: d.ip })}`}>View logs</Link>
      </div>
    </div>
  );
}
