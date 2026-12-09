'use client';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DestPoint, GeoFlow, GeoPoint, placeLabel } from '@/lib/api';
import { COUNTRY_NAMES, COUNTRY_PATHS } from '@/lib/countryPaths';
import { flag } from '@/lib/geo';
import { parseDate } from '@/lib/time';
import { LAND_PATH, MAP_H, MAP_LAT_TOP, MAP_SCALE, MAP_W } from '@/lib/worldPath';
import { SEV_COLOR } from './ui';

const project = (lat: number, lon: number) => ({
  x: (lon + 180) * MAP_SCALE,
  y: Math.min(MAP_H - 2, Math.max(2, (MAP_LAT_TOP - lat) * MAP_SCALE)),
});
const SEV_RANK: Record<string, number> = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const MIN_W = MAP_W / 24;
const RECENT_MS = 5 * 60_000;

interface View { x: number; y: number; w: number }
const FULL: View = { x: 0, y: 0, w: MAP_W };
const clampView = (v: View): View => {
  const w = Math.min(MAP_W, Math.max(MIN_W, v.w));
  const h = (w * MAP_H) / MAP_W;
  return { w, x: Math.min(MAP_W - w, Math.max(0, v.x)), y: Math.min(MAP_H - h, Math.max(0, v.y)) };
};

export interface WorldMapProps {
  points: GeoPoint[];
  home?: { lat: number; lon: number; label: string } | null;
  selectedIp?: string | null;
  onSelect?: (p: GeoPoint | null) => void;
  /** Draw origin → target curves (only possible when the server knows where "home" is). */
  arcs?: boolean;
  /** Smaller markers and no zoom controls for compact panels. */
  compact?: boolean;
  className?: string;
  /** Hide the source-IP markers (e.g. when only the heatmap or destinations are of interest). */
  hideSources?: boolean;
  /** Country heatmap: ISO alpha-2 code -> value. Fill intensity follows the square root of the value. */
  heat?: Record<string, number>;
  heatLabel?: string;
  heatColor?: string;
  selectedCountry?: string | null;
  onCountry?: (cc: string | null) => void;
  /** Source -> destination connections, drawn as animated curves. */
  flows?: GeoFlow[];
  /** Destination IPs, drawn as squares. */
  destinations?: DestPoint[];
  selectedDest?: string | null;
  onSelectDest?: (d: DestPoint | null) => void;
}

type Hover =
  | { kind: 'src'; p: GeoPoint; x: number; y: number }
  | { kind: 'dst'; d: DestPoint; x: number; y: number }
  | { kind: 'flow'; f: GeoFlow; x: number; y: number }
  | { kind: 'country'; cc: string; x: number; y: number };

const FLOW_COLOR = { inbound: '#fb7185', outbound: '#a78bfa', external: '#38bdf8' } as const;
const DEST_COLOR = '#c084fc';
const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
const fmtB = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} KB` : `${n} B`);

/** Country polygons are static, so they are memoised per heat dataset instead of re-rendered on every pan or zoom. */
const Countries = memo(function Countries({ heat, color, selected }: { heat?: Record<string, number>; color: string; selected?: string | null }) {
  const max = Math.max(1, ...Object.values(heat ?? {}));
  const rgb = hexRgb(color);
  return (
    <g>
      {Object.entries(COUNTRY_PATHS).map(([cc, d]) => {
        const v = heat?.[cc] ?? 0;
        const t = v > 0 ? Math.sqrt(v / max) : 0;
        return <path key={cc} data-cc={cc} d={d} fill={t ? `rgba(${rgb},${(0.14 + 0.74 * t).toFixed(3)})` : 'transparent'}
          stroke={selected === cc ? '#ffffff' : t ? `rgba(${rgb},0.9)` : '#1d3366'} strokeWidth={selected === cc ? 1.6 : 0.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="cursor-pointer" />;
      })}
    </g>
  );
});

/**
 * Real-geometry world map (Natural Earth land, equirectangular) with markers placed at geolocated source IPs.
 * Marker area follows event volume, colour follows the worst severity seen for that IP, and a ping marks IPs active in the last 5 minutes.
 */
export default function WorldMap({ points, home, selectedIp, onSelect, arcs, compact, className = '', hideSources, heat, heatLabel = 'events', heatColor = '#f97316', selectedCountry, onCountry, flows, destinations, selectedDest, onSelectDest }: WorldMapProps) {
  const [view, setView] = useState<View>(FULL);
  const [hover, setHover] = useState<Hover | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ px: number; py: number; v: View; moved: boolean; cc: string | null } | null>(null);
  const k = view.w / MAP_W; // world units per screen-scaled unit; keeps markers a constant on-screen size while zooming
  const now = Date.now();

  const max = useMemo(() => Math.max(1, ...points.map((p) => p.events)), [points]);
  const ordered = useMemo(() => [...points].sort((a, b) => (SEV_RANK[a.worstSeverity] ?? 0) - (SEV_RANK[b.worstSeverity] ?? 0) || a.events - b.events), [points]);

  /** Maps a pointer position to world coordinates, accounting for the letterboxing of `preserveAspectRatio="meet"`. */
  const toWorld = useCallback((v: View, clientX: number, clientY: number) => {
    const el = box.current;
    if (!el) return { x: v.x + v.w / 2, y: v.y + (v.w * MAP_H) / MAP_W / 2, scale: 1 };
    const r = el.getBoundingClientRect();
    const vh = (v.w * MAP_H) / MAP_W;
    const scale = Math.min(r.width / v.w, r.height / vh) || 1;
    const offX = (r.width - v.w * scale) / 2, offY = (r.height - vh * scale) / 2;
    return { x: v.x + (clientX - r.left - offX) / scale, y: v.y + (clientY - r.top - offY) / scale, scale };
  }, []);

  /** Zooms by `factor` keeping the world point under (clientX, clientY) fixed; defaults to the view centre. */
  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    setView((v) => {
      const w = Math.min(MAP_W, Math.max(MIN_W, v.w * factor));
      const vh = (v.w * MAP_H) / MAP_W;
      const el = box.current;
      const anchor = clientX !== undefined && clientY !== undefined && el ? toWorld(v, clientX, clientY) : { x: v.x + v.w / 2, y: v.y + vh / 2 };
      const ratio = w / v.w;
      return clampView({ w, x: anchor.x - (anchor.x - v.x) * ratio, y: anchor.y - (anchor.y - v.y) * ratio });
    });
  }, [toWorld]);

  // Wheel zoom needs a non-passive listener so the page does not scroll while zooming.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.deltaY > 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Fly to the selected IP when it is chosen from elsewhere (table, URL).
  const lastFly = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedIp || lastFly.current === selectedIp) { if (!selectedIp) lastFly.current = null; return; }
    const p = points.find((x) => x.ip === selectedIp);
    if (!p) return;
    lastFly.current = selectedIp;
    const c = project(p.latitude, p.longitude);
    setView((v) => {
      const w = Math.min(v.w, MAP_W / 3);
      const h = (w * MAP_H) / MAP_W;
      return clampView({ w, x: c.x - w / 2, y: c.y - h / 2 });
    });
  }, [selectedIp, points]);

  function down(e: React.PointerEvent) {
    drag.current = { px: e.clientX, py: e.clientY, v: view, moved: false, cc: (e.target as Element).getAttribute?.('data-cc') ?? null };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current, el = box.current;
    if (!d || !el) return;
    const dx = e.clientX - d.px, dy = e.clientY - d.py;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.moved) {
      const { scale } = toWorld(d.v, 0, 0);
      setView(clampView({ w: d.v.w, x: d.v.x - dx / scale, y: d.v.y - dy / scale }));
    }
  }
  function up(e: React.PointerEvent) {
    const d = drag.current; drag.current = null;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    if (d && !d.moved) {
      const cc = d.cc; // read at pointer-down: the svg holds pointer capture, so the pointer-up target is the svg itself
      if (cc && onCountry) onCountry(cc === selectedCountry ? null : cc);
      else { onSelect?.(null); onSelectDest?.(null); onCountry?.(null); }
    }
  }
  const rel = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function overMap(e: React.PointerEvent) {
    if (drag.current?.moved) return;
    const cc = (e.target as Element).getAttribute?.('data-cc');
    if (cc && heat) setHover({ kind: 'country', cc, ...rel(e) });
    else setHover((h) => (h?.kind === 'country' ? null : h));
  }

  const vb = `${view.x} ${view.y} ${view.w} ${(view.w * MAP_H) / MAP_W}`;
  const homePos = home ? project(home.lat, home.lon) : null;
  const arcPoints = arcs && homePos ? ordered.filter((p) => p.alerts > 0 || p.highSeverity > 0).slice(-60) : [];
  const meridians = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180];
  const parallels = [-60, -30, 0, 30, 60];
  const rBase = compact ? 3.4 : 4.4, rScale = compact ? 8 : 12;

  return (
    <div ref={box} className={`relative h-full w-full select-none overflow-hidden rounded-md border border-line/70 bg-[#050a16] ${className}`} style={{ touchAction: 'none' }}>
      <svg ref={svg} viewBox={vb} preserveAspectRatio="xMidYMid meet" className="h-full w-full cursor-grab active:cursor-grabbing" role="img" aria-label="World map of geolocated source IPs"
        onPointerDown={down} onPointerMove={(e) => { move(e); overMap(e); }} onPointerUp={up} onPointerLeave={() => { drag.current = null; setHover(null); }} onDoubleClick={(e) => zoomAt(0.6, e.clientX, e.clientY)}>
        <defs>
          <radialGradient id="oceanGlow" cx="50%" cy="40%" r="75%"><stop offset="0%" stopColor="#0c1a33" /><stop offset="100%" stopColor="#050a16" /></radialGradient>
          <filter id="mk-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation={1.6 * k + 0.4} /></filter>
        </defs>
        <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="url(#oceanGlow)" />
        {meridians.map((l) => <line key={`m${l}`} x1={(l + 180) * MAP_SCALE} x2={(l + 180) * MAP_SCALE} y1="0" y2={MAP_H} stroke="#13203b" strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.7" />)}
        {parallels.map((l) => <line key={`p${l}`} y1={(MAP_LAT_TOP - l) * MAP_SCALE} y2={(MAP_LAT_TOP - l) * MAP_SCALE} x1="0" x2={MAP_W} stroke={l === 0 ? '#1c2f55' : '#13203b'} strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.7" />)}
        <path d={LAND_PATH} fill="#10203f" stroke="#26407a" strokeWidth="0.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <Countries heat={heat} color={heatColor} selected={selectedCountry} />

        {(flows ?? []).map((f, i) => {
          const a = project(f.src.latitude, f.src.longitude), b = project(f.dst.latitude, f.dst.longitude);
          const mx = (a.x + b.x) / 2, dist = Math.hypot(a.x - b.x, a.y - b.y);
          const my = Math.min(a.y, b.y) - Math.min(90, dist * 0.28);
          const d = `M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`;
          const color = f.highSeverity > 0 ? SEV_COLOR[f.worstSeverity] ?? FLOW_COLOR[f.direction] : FLOW_COLOR[f.direction];
          const w = 0.9 + Math.min(2.2, Math.log10(f.events + 1) * 0.7);
          return (
            <g key={`f${i}`} onPointerEnter={(e) => setHover({ kind: 'flow', f, ...rel(e) })} onPointerMove={(e) => setHover({ kind: 'flow', f, ...rel(e) })} onPointerLeave={() => setHover(null)} onPointerDown={(e) => e.stopPropagation()}>
              <path d={d} fill="none" stroke={color} strokeOpacity="0.55" strokeWidth={w} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" className="map-flow" />
              <path d={d} fill="none" stroke="transparent" strokeWidth="10" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}

        {(destinations ?? []).map((d) => {
          const c = project(d.latitude, d.longitude);
          const r = (3.6 + Math.sqrt(d.events / Math.max(1, ...(destinations ?? []).map((x) => x.events))) * 7) * k;
          const picked = selectedDest === d.ip;
          return (
            <g key={`d${d.ip}`} tabIndex={0} role="button" aria-label={`Destination ${d.ip}, ${placeLabel(d)}, ${d.events} events`} className="cursor-pointer outline-none"
              onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onSelectDest?.(d); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDest?.(d); } }}
              onPointerEnter={(e) => setHover({ kind: 'dst', d, ...rel(e) })} onPointerMove={(e) => setHover({ kind: 'dst', d, ...rel(e) })} onPointerLeave={() => setHover(null)}>
              <rect x={c.x - r} y={c.y - r} width={r * 2} height={r * 2} rx={r * 0.25} fill={DEST_COLOR} fillOpacity="0.3" stroke={picked ? '#fff' : DEST_COLOR} strokeWidth={picked ? 2 : 1.2} vectorEffect="non-scaling-stroke" />
              <rect x={c.x - r * 0.3} y={c.y - r * 0.3} width={r * 0.6} height={r * 0.6} fill="#fff" fillOpacity="0.85" />
            </g>
          );
        })}

        {homePos && arcPoints.map((p) => {
          const a = project(p.latitude, p.longitude);
          const mx = (a.x + homePos.x) / 2, dist = Math.hypot(a.x - homePos.x, a.y - homePos.y);
          const my = Math.min(a.y, homePos.y) - Math.min(90, dist * 0.28);
          return <path key={`arc-${p.ip}`} d={`M${a.x} ${a.y} Q${mx} ${my} ${homePos.x} ${homePos.y}`} fill="none" stroke={SEV_COLOR[p.worstSeverity] ?? SEV_COLOR.INFO} strokeOpacity="0.45" strokeWidth="1.1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" className="map-flow" />;
        })}

        {(hideSources ? [] : ordered).map((p) => {
          const c = project(p.latitude, p.longitude);
          const color = SEV_COLOR[p.worstSeverity] ?? SEV_COLOR.INFO;
          const r = (rBase + Math.sqrt(p.events / max) * rScale) * k;
          const lastSeen = parseDate(p.lastSeen);
          const recent = lastSeen ? now - lastSeen.getTime() < RECENT_MS : false;
          const picked = selectedIp === p.ip;
          return (
            <g key={p.ip} tabIndex={0} role="button" aria-label={`${p.ip}, ${placeLabel(p)}, ${p.events} events, ${p.alerts} alerts`} className="cursor-pointer outline-none"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onSelect?.(p); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(p); } }}
              onPointerEnter={(e) => setHover({ kind: 'src', p, ...rel(e) })}
              onPointerMove={(e) => setHover({ kind: 'src', p, ...rel(e) })}
              onPointerLeave={() => setHover(null)}>
              <circle cx={c.x} cy={c.y} r={r * 1.9} fill={color} opacity="0.22" filter="url(#mk-glow)" />
              {recent && <circle cx={c.x} cy={c.y} r={r} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" className="map-ping" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />}
              <circle cx={c.x} cy={c.y} r={r} fill={color} fillOpacity="0.38" stroke={picked ? '#ffffff' : color} strokeWidth={picked ? 2 : 1.2} vectorEffect="non-scaling-stroke" />
              <circle cx={c.x} cy={c.y} r={Math.max(1.1 * k * 2, r * 0.28)} fill="#fff" fillOpacity="0.9" />
            </g>
          );
        })}

        {homePos && (
          <g aria-label={home!.label}>
            <rect x={homePos.x - 5 * k} y={homePos.y - 5 * k} width={10 * k} height={10 * k} transform={`rotate(45 ${homePos.x} ${homePos.y})`} fill="#34d399" stroke="#d1fae5" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>

      {hover && (
        <div className="pointer-events-none absolute z-10 max-w-[260px] rounded-md border border-line bg-[#070d1c]/95 px-2.5 py-2 text-[11px] shadow-2xl backdrop-blur"
          style={{ left: Math.max(4, Math.min(hover.x + 14, (box.current?.clientWidth ?? 300) - 270)), top: Math.max(4, hover.y - 8) }}>
          {hover.kind === 'src' && (<>
            <div className="font-mono text-xs text-slate-50">{hover.p.ip} <span className="text-slate-500">source</span></div>
            <div className="text-slate-300">{flag(hover.p.countryCode ?? '')} {placeLabel(hover.p)}</div>
            {(hover.p.asn || hover.p.org) && <div className="truncate text-slate-500">{[hover.p.asn, hover.p.org].filter(Boolean).join(' · ')}</div>}
            <div className="mt-1 flex gap-3 text-slate-400"><span><b className="text-slate-100">{hover.p.events.toLocaleString()}</b> events</span><span><b className="text-slate-100">{hover.p.alerts}</b> alerts</span>{hover.p.failedLogins > 0 && <span><b className="text-slate-100">{hover.p.failedLogins}</b> failed logins</span>}</div>
          </>)}
          {hover.kind === 'dst' && (<>
            <div className="font-mono text-xs text-slate-50">{hover.d.ip} <span className="text-slate-500">destination</span></div>
            <div className="text-slate-300">{flag(hover.d.countryCode ?? '')} {placeLabel(hover.d)}</div>
            {(hover.d.asn || hover.d.org) && <div className="truncate text-slate-500">{[hover.d.asn, hover.d.org].filter(Boolean).join(' · ')}</div>}
            <div className="mt-1 flex flex-wrap gap-x-3 text-slate-400"><span><b className="text-slate-100">{hover.d.events.toLocaleString()}</b> events</span><span><b className="text-slate-100">{hover.d.uniqueSources}</b> sources</span>{hover.d.bytes > 0 && <span><b className="text-slate-100">{fmtB(hover.d.bytes)}</b> out</span>}{hover.d.topPort != null && <span>port <b className="text-slate-100">{hover.d.topPort}</b></span>}</div>
          </>)}
          {hover.kind === 'flow' && (<>
            <div className="font-mono text-xs text-slate-50">{hover.f.src.ip} → {hover.f.dst.ip}</div>
            <div className="text-slate-300">{flag(hover.f.src.countryCode ?? '')} {hover.f.src.isHome ? hover.f.src.country : [hover.f.src.city, hover.f.src.country].filter(Boolean).join(', ')} → {flag(hover.f.dst.countryCode ?? '')} {hover.f.dst.isHome ? hover.f.dst.country : [hover.f.dst.city, hover.f.dst.country].filter(Boolean).join(', ')}</div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-slate-400"><span className="capitalize">{hover.f.direction}</span><span><b className="text-slate-100">{hover.f.events.toLocaleString()}</b> events</span>{hover.f.blocked > 0 && <span><b className="text-slate-100">{hover.f.blocked}</b> blocked</span>}{hover.f.bytes > 0 && <span><b className="text-slate-100">{fmtB(hover.f.bytes)}</b></span>}{hover.f.topPort != null && <span>port <b className="text-slate-100">{hover.f.topPort}</b></span>}</div>
          </>)}
          {hover.kind === 'country' && (<>
            <div className="text-xs text-slate-50">{flag(hover.cc)} {COUNTRY_NAMES[hover.cc] ?? hover.cc}</div>
            <div className="text-slate-400"><b className="text-slate-100">{(heat?.[hover.cc] ?? 0).toLocaleString()}</b> {heatLabel}</div>
          </>)}
        </div>
      )}

      <div className="absolute bottom-2 left-2 flex items-center gap-2.5 rounded border border-line/70 bg-[#070d1c]/85 px-2 py-1 text-[10px] text-slate-400 backdrop-blur">
        {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as const).map((s) => <span key={s} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: SEV_COLOR[s] }} />{s[0] + s.slice(1).toLowerCase()}</span>)}
        {homePos && <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rotate-45 bg-emerald-400" />{home!.label}</span>}
        {!!destinations?.length && <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-[2px]" style={{ background: DEST_COLOR }} />Destination</span>}
      </div>
      {heat && Object.keys(heat).length > 0 && (
        <div className="absolute bottom-2 right-2 rounded border border-line/70 bg-[#070d1c]/85 px-2 py-1 text-[10px] text-slate-400 backdrop-blur">
          <div className="mb-0.5">Country heat · {heatLabel}</div>
          <div className="h-1.5 w-28 rounded-sm" style={{ background: `linear-gradient(90deg, rgba(${hexRgb(heatColor)},0.14), rgba(${hexRgb(heatColor)},0.88))` }} />
          <div className="mt-0.5 flex justify-between"><span>0</span><span>{Math.max(...Object.values(heat)).toLocaleString()}</span></div>
        </div>
      )}
      {!compact && (
        <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded border border-line/70 bg-[#070d1c]/85 text-sm backdrop-blur">
          <button aria-label="Zoom in" className="px-2 py-0.5 text-slate-300 hover:bg-line/60" onClick={() => zoomAt(0.7)}>+</button>
          <button aria-label="Zoom out" className="border-t border-line/70 px-2 py-0.5 text-slate-300 hover:bg-line/60" onClick={() => zoomAt(1 / 0.7)}>−</button>
          <button aria-label="Reset view" className="border-t border-line/70 px-2 py-0.5 text-[10px] text-slate-400 hover:bg-line/60" onClick={() => setView(FULL)}>⟲</button>
        </div>
      )}
    </div>
  );
}
