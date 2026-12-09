'use client';
import Link from 'next/link';
import { IpLocationResp, isPrivateIp, placeLabel, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { flag } from '@/lib/geo';
import { usePermissions } from '@/lib/permissions';

/** Where an IP is, who owns the network, and one-click pivots. Private ranges are labelled, never looked up. */
export default function IpIntel({ ip, label }: { ip: string | null | undefined; label?: string }) {
  const { can } = usePermissions();
  const value = ip?.trim() || '';
  const priv = !!value && isPrivateIp(value);
  const lookup = !!value && !priv && can('ip:check');
  const q = useApi<IpLocationResp>(lookup ? `/ip-reputation/${encodeURIComponent(value)}/location` : null);
  if (!value) return null;
  const loc = q.data?.location;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-line/60 bg-bg/50 px-2.5 py-1.5 text-xs">
      {label && <span className="text-slate-500">{label}</span>}
      <span className="font-mono text-slate-100">{value}</span>
      {priv ? <span className="text-slate-400">Private / internal address</span>
        : !lookup ? <span className="text-slate-500">Location lookup needs the IP-check permission</span>
        : q.loading && !q.data ? <span className="text-slate-500">Locating…</span>
        : q.error ? <span className="text-slate-500">Location unavailable</span>
        : loc ? <span className="text-slate-300">{flag(loc.countryCode ?? '')} {placeLabel(loc)}{loc.asn || loc.org ? <span className="text-slate-500"> · {[loc.asn, loc.org].filter(Boolean).join(' ')}</span> : null}</span>
        : <span className="text-slate-500">{q.data && !q.data.enabled ? 'Geolocation disabled on the server' : 'No location found for this address'}</span>}
      <span className="ml-auto flex gap-2">
        {can('ip:check') && <Link className="text-accent hover:underline" href={`/ip-reputation${qs({ ip: value })}`}>Reputation</Link>}
        <Link className="text-accent hover:underline" href={`/logs${qs({ sourceIp: value })}`}>Logs</Link>
        {!priv && can('analytics:read') && <Link className="text-accent hover:underline" href={`/threat-map${qs({ ip: value })}`}>Map</Link>}
      </span>
    </div>
  );
}
