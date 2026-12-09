'use client';
import { FormEvent, useState } from 'react';
import { api, GeoPoint, IpLocationResp, IpReputationResult, placeLabel } from '@/lib/api';
import { flag } from '@/lib/geo';
import WorldMap from '@/components/WorldMap';
import { useInitialParams } from '@/lib/hooks';
import { Err, fmt, PageTitle, SeverityBadge } from '@/components/ui';

const verdictColor: Record<string, string> = { malicious: 'text-red-300', suspicious: 'text-orange-300', clean: 'text-green-300', unknown: 'text-slate-300' };
const providerNote: Record<string, string> = {
  ok: 'Fresh AbuseIPDB result', cached: 'Cached AbuseIPDB result', not_configured: 'AbuseIPDB is not configured on the server — verdict is based on local threat intel only',
  skipped_reserved: 'Private/reserved address — not sent to external providers', error: 'External provider failed — verdict is based on local data only',
};

export default function IpReputationPage() {
  const [ip, setIp] = useState('');
  const [res, setRes] = useState<IpReputationResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [geo, setGeo] = useState<IpLocationResp | null>(null);

  async function check(value: string, refresh = false) {
    setBusy(true); setError('');
    try {
      const r = await api<IpReputationResult>(`/ip-reputation/${encodeURIComponent(value.trim())}${refresh ? '?refresh=true' : ''}`);
      setRes(r); setHistory((h) => [r.ip, ...h.filter((x) => x !== r.ip)].slice(0, 8));
      setGeo(null);
      if (r.scope === 'public') api<IpLocationResp>(`/ip-reputation/${encodeURIComponent(r.ip)}/location`).then(setGeo).catch(() => setGeo(null));
    } catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed'); setRes(null); setGeo(null); }
    setBusy(false);
  }
  useInitialParams(['ip'], (v) => { setIp(v.ip); void check(v.ip); });
  const submit = (e: FormEvent) => { e.preventDefault(); if (ip.trim()) void check(ip); };

  return (
    <div className="space-y-4">
      <PageTitle title="IP Reputation" />
      <form onSubmit={submit} className="flex gap-2"><input className="inp" placeholder="IPv4 or IPv6 address" value={ip} onChange={(e) => setIp(e.target.value)} /><button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Check'}</button></form>
      {history.length > 0 && <div className="flex flex-wrap gap-2 text-xs">{history.map((h) => <button key={h} className="btn2 !py-1 font-mono" onClick={() => { setIp(h); void check(h); }}>{h}</button>)}</div>}
      <Err msg={error} />
      {res && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card space-y-2">
            <div className="font-mono text-sm">{res.ip}</div>
            <div className={`text-2xl font-semibold uppercase ${verdictColor[res.verdict] || ''}`}>{res.verdict}</div>
            <div className="text-xs text-slate-400">Risk score {res.score}/100 · {res.scope}</div>
            <div className="h-2 overflow-hidden rounded bg-line"><div className="h-full" style={{ width: `${res.score}%`, background: res.score >= 75 ? '#ef4444' : res.score >= 25 ? '#f97316' : '#22c55e' }} /></div>
            <div className="text-xs text-slate-500">{providerNote[res.providerStatus] || res.providerStatus}<br />Checked {fmt(res.checkedAt)}</div>
            <button className="btn2" disabled={busy} onClick={() => check(res.ip, true)}>Refresh from provider</button>
          </div>
          <div className="card space-y-1 text-sm">
            <h2 className="mb-1 text-sm font-medium text-slate-300">External report</h2>
            {res.external ? (<dl className="space-y-1 text-xs text-slate-400">
              <div>Abuse confidence: <span className="text-slate-100">{res.external.score}%</span></div><div>Country: <span className="text-slate-100">{res.external.countryCode || '—'}</span></div>
              <div>ISP: <span className="text-slate-100">{res.external.isp || '—'}</span></div><div>Domain: <span className="text-slate-100">{res.external.domain || '—'}</span></div>
              <div>Usage: <span className="text-slate-100">{res.external.usageType || '—'}</span></div><div>Reports: <span className="text-slate-100">{res.external.totalReports}</span></div>
              <div>Last reported: <span className="text-slate-100">{fmt(res.external.lastReportedAt)}</span></div></dl>) : <div className="text-xs text-slate-500">No external data.</div>}
            <h2 className="pt-3 text-sm font-medium text-slate-300">Local activity (7 days)</h2>
            <dl className="text-xs text-slate-400"><div>Events: <span className="text-slate-100">{res.localActivity.events7d}</span></div><div>Failed logins: <span className="text-slate-100">{res.localActivity.failedLogins7d}</span></div><div>Open alerts: <span className="text-slate-100">{res.localActivity.openAlerts}</span></div></dl>
          </div>
          <div className="card">
            <h2 className="mb-2 text-sm font-medium text-slate-300">Threat intel matches ({res.indicators.length})</h2>
            <ul className="space-y-2 text-xs">{res.indicators.length === 0 && <li className="text-slate-500">No matching indicators.</li>}
              {res.indicators.map((i) => <li key={i.id} className="rounded bg-bg p-2"><div className="flex items-center justify-between"><span className="font-mono">{i.value}</span><SeverityBadge value={i.severity} /></div><div className="text-slate-400">{i.source} · confidence {i.confidence}%{i.tags.length ? ` · ${i.tags.join(', ')}` : ''}</div>{i.description && <div className="text-slate-300">{i.description}</div>}</li>)}</ul>
          </div>
          <div className="card space-y-2 lg:col-span-3">
            <h2 className="text-sm font-medium text-slate-300">Location</h2>
            {res.scope !== 'public' ? <div className="text-xs text-slate-500">Private or reserved address: it has no public location and is never sent to a geolocation provider.</div> :
              !geo ? <div className="text-xs text-slate-500">Locating…</div> :
              !geo.location ? <div className="text-xs text-slate-500">{geo.enabled ? 'No location could be determined for this address.' : 'IP geolocation is disabled on the server (GEOIP_ENABLED=false).'}</div> : (
                <div className="grid gap-3 md:grid-cols-[1fr_320px]">
                  <div className="h-56"><WorldMap compact selectedIp={geo.location.ip} points={[asPoint(geo.location, res)]} /></div>
                  <dl className="space-y-1 text-xs text-slate-400">
                    <div>Place: <span className="text-slate-100">{flag(geo.location.countryCode ?? '')} {placeLabel(geo.location)}</span></div>
                    <div>Network: <span className="text-slate-100">{[geo.location.asn, geo.location.org].filter(Boolean).join(' · ') || '—'}</span></div>
                    <div>Time zone: <span className="text-slate-100">{geo.location.timezone || '—'}</span></div>
                    <div>Coordinates: <span className="text-slate-100">{geo.location.latitude.toFixed(2)}, {geo.location.longitude.toFixed(2)}</span></div>
                    <div>Source: <span className="text-slate-100">{geo.location.provider}</span> · checked {fmt(geo.location.checkedAt)}</div>
                    <p className="pt-1 text-[11px] text-slate-500">Approximate: locates the network that owns the address, not a person.</p>
                  </dl>
                </div>)}
          </div>
        </div>)}
    </div>
  );
}

function asPoint(l: NonNullable<IpLocationResp['location']>, r: IpReputationResult): GeoPoint {
  const sev = r.verdict === 'malicious' ? 'CRITICAL' : r.verdict === 'suspicious' ? 'HIGH' : 'INFO';
  return { ip: l.ip, latitude: l.latitude, longitude: l.longitude, city: l.city, region: l.region, country: l.country, countryCode: l.countryCode, asn: l.asn, org: l.org,
    events: Math.max(1, r.localActivity.events7d), failedLogins: r.localActivity.failedLogins7d, highSeverity: 0, alerts: r.localActivity.openAlerts, worstSeverity: sev, lastSeen: new Date(0).toISOString(), locatedAt: l.checkedAt };
}
