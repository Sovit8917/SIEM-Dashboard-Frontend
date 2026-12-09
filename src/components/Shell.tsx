'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { api, logout, storedUser, storeUser, tokens, User } from '@/lib/api';
import { permissionsOf } from '@/lib/permissions';
import { RealtimeProvider, useRealtime } from '@/lib/realtime';
import { formatClock, getLocalTimeZone } from '@/lib/time';
import { ErrorBoundary, SEV_COLOR } from './ui';

const groups = [
  { title: 'Monitor', items: [
    { href: '/', label: 'Dashboard', perm: 'analytics:read', icon: '▦' },
    { href: '/live', label: 'Live Monitor', perm: 'alerts:read', icon: '◉' },
    { href: '/threat-map', label: 'Threat Map', perm: 'analytics:read', icon: '◍' },
    { href: '/alerts', label: 'Alerts', perm: 'alerts:read', icon: '▲' },
    { href: '/logs', label: 'SIEM Logs', perm: 'logs:read', icon: '≡' },
  ] },
  { title: 'Respond', items: [
    { href: '/incidents', label: 'Incidents', perm: 'incidents:read', icon: '✚' },
  ] },
  { title: 'Intelligence', items: [
    { href: '/threat-intel', label: 'Threat Intel', perm: 'intel:read', icon: '◈' },
    { href: '/ip-reputation', label: 'IP Reputation', perm: 'ip:check', icon: '⌖' },
    { href: '/mitre', label: 'MITRE ATT&CK', perm: 'analytics:read', icon: '▥' },
  ] },
  { title: 'Platform', items: [
    { href: '/analytics', label: 'Analytics', perm: 'analytics:read', icon: '∿' },
    { href: '/assets', label: 'Assets', perm: 'assets:read', icon: '▣' },
    { href: '/sources', label: 'Log Sources', perm: 'sources:read', icon: '⇄' },
    { href: '/reports', label: 'Reports', perm: 'reports:read', icon: '❐' },
    { href: '/system', label: 'System Health', perm: 'analytics:read', icon: '♥' },
  ] },
  { title: 'Administration', items: [
    { href: '/audit', label: 'Audit Log', perm: 'audit:read', icon: '☰' },
    { href: '/users', label: 'Users & Roles', perm: 'users:read', icon: '☺' },
  ] },
];
const all = groups.flatMap((g) => g.items);

/** Ctrl/⌘+K: jump to any page the role can open, or pivot straight to an IP or a log search. */
function CommandPalette({ perms, onClose }: { perms: string[]; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState('');
  const [i, setI] = useState(0);
  const q = v.trim();
  const isIp = /^[0-9a-f:.]{3,45}$/i.test(q) && (q.includes('.') || q.includes(':'));
  const entries = [
    ...(q && isIp && perms.includes('ip:check') ? [{ label: `Investigate IP ${q}`, href: `/ip-reputation?ip=${encodeURIComponent(q)}` }] : []),
    ...(q && isIp && perms.includes('analytics:read') ? [{ label: `Show ${q} on the threat map`, href: `/threat-map?ip=${encodeURIComponent(q)}` }] : []),
    ...(q && perms.includes('logs:read') ? [{ label: `Search logs for "${q}"`, href: `/logs?q=${encodeURIComponent(q)}` }] : []),
    ...all.filter((n) => perms.includes(n.perm) && n.label.toLowerCase().includes(q.toLowerCase())).map((n) => ({ label: `Go to ${n.label}`, href: n.href })),
  ].slice(0, 9);
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-4 pt-[14vh] backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="card w-full max-w-lg !p-0" onClick={(e) => e.stopPropagation()}>
        <input autoFocus className="inp !rounded-b-none !border-0 !border-b !border-line !bg-transparent !py-3" placeholder="Type a page name, an IP address or a log search…" value={v}
          onChange={(e) => { setV(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(entries.length - 1, x + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            else if (e.key === 'Enter' && entries[i]) go(entries[i]!.href);
          }} />
        <ul className="max-h-72 overflow-auto p-1.5">
          {entries.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matches</li>}
          {entries.map((e, k) => <li key={e.href + k}><button onClick={() => go(e.href)} onMouseEnter={() => setI(k)} className={`w-full rounded-md px-3 py-2 text-left text-sm ${k === i ? 'bg-accent/15 text-accent' : 'text-slate-300'}`}>{e.label}</button></li>)}
        </ul>
      </div>
    </div>
  );
}

function Conn() {
  const { state } = useRealtime();
  const c = state === 'connected' ? 'bg-green-400 pulse-dot' : state === 'connecting' ? 'bg-yellow-400' : 'bg-red-500';
  return <span className="flex items-center gap-1.5 text-xs text-slate-400" title="Realtime connection"><span className={`inline-block h-2 w-2 rounded-full ${c}`} />{state === 'connected' ? 'Live' : state === 'connecting' ? 'Connecting' : 'Offline'}</span>;
}

function Threat() {
  const { stats } = useRealtime();
  if (!stats) return null;
  const crit = stats.openAlerts.CRITICAL || 0, high = stats.openAlerts.HIGH || 0;
  return (
    <div className="hidden items-center gap-3 text-xs lg:flex">
      <span style={{ color: SEV_COLOR.CRITICAL }}>● {crit} critical</span>
      <span style={{ color: SEV_COLOR.HIGH }}>● {high} high</span>
      <span className="text-slate-400">{(stats.eventsLastMinute / 60).toFixed(1)} EPS</span>
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  return <span className="hidden font-mono text-xs text-slate-400 xl:inline" suppressHydrationWarning title={now ? getLocalTimeZone() : undefined}>{now ? formatClock(now) : ''}</span>;
}

export default function Shell({ children }: { children: ReactNode }) { return <Gate>{children}</Gate>; }

function Gate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [q, setQ] = useState('');
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    if (!tokens.access()) { router.replace('/login'); return; }
    setUser(storedUser());
    setMini(localStorage.getItem('soc_nav_mini') === '1');
    setReady(true);
    api<User>('/auth/me').then((me) => { storeUser(me); setUser(me); }).catch(() => {});
  }, [router]);
  useEffect(() => setOpen(false), [path]);
  if (!ready) return null;

  const perms = permissionsOf(user);
  const active = (h: string) => (h === '/' ? path === '/' : path.startsWith(h));
  const current = all.find((n) => active(n.href));
  const denied = current && !perms.includes(current.perm);
  const toggleMini = () => { setMini((m) => { localStorage.setItem('soc_nav_mini', m ? '0' : '1'); return !m; }); };

  function search(e: FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (!v) return;
    const isIp = /^[0-9a-f:.]{3,45}$/i.test(v) && (v.includes('.') || v.includes(':'));
    if (isIp && perms.includes('ip:check')) router.push(`/ip-reputation?ip=${encodeURIComponent(v)}`);
    else router.push(`/logs?q=${encodeURIComponent(v)}`);
    setQ('');
  }

  return (
    <RealtimeProvider>
      {palette && <CommandPalette perms={perms} onClose={() => setPalette(false)} />}
      <div className="flex min-h-screen">
        <aside aria-label="Primary" className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-[#060b17] transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 ${mini ? 'md:w-14' : 'md:w-56'} ${open ? '' : '-translate-x-full'}`}>
          <div className="flex h-12 items-center gap-2 border-b border-line px-3.5">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm text-slate-950" style={{ background: 'linear-gradient(135deg,#4cc2ff,#8b8cf8)', boxShadow: '0 0 18px -4px rgba(76,194,255,.7)' }}>◈</span>
            {!mini && <div className="leading-tight"><div className="text-sm font-semibold text-slate-50">SOC Command</div><div className="text-[10px] text-slate-500">Security operations</div></div>}
          </div>
          <nav className="flex-1 space-y-3 overflow-y-auto px-2 py-3">
            {groups.map((g) => {
              const items = g.items.filter((n) => perms.includes(n.perm));
              if (!items.length) return null;
              return (
                <div key={g.title}>
                  {!mini && <div className="mb-1 px-2 text-[11px] text-slate-500">{g.title}</div>}
                  {items.map((n) => (
                    <Link key={n.href} href={n.href} title={n.label} aria-current={active(n.href) ? 'page' : undefined}
                      className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${active(n.href) ? 'bg-accent/12 text-accent shadow-[inset_2px_0_0_#4cc2ff]' : 'text-slate-300 hover:bg-line/60'}`}>
                      <span className="w-4 shrink-0 text-center text-xs opacity-80">{n.icon}</span>{!mini && n.label}
                    </Link>))}
                </div>);
            })}
          </nav>
          <button onClick={toggleMini} className="hidden border-t border-line px-3 py-2 text-left text-xs text-slate-500 hover:text-slate-200 md:block">{mini ? '»' : '« Collapse'}</button>
        </aside>
        {open && <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={() => setOpen(false)} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-line bg-[#060b17]/90 px-3 backdrop-blur md:px-4">
            <button className="btn2 md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>☰</button>
            <form onSubmit={search} className="max-w-sm flex-1" role="search">
              <div className="relative"><input className="inp pr-14" aria-label="Search" placeholder="Search IP, user, host or message…" value={q} onChange={(e) => setQ(e.target.value)} /><button type="button" onClick={() => setPalette(true)} aria-label="Open command palette" className="kbd absolute right-1.5 top-1/2 -translate-y-1/2">Ctrl K</button></div>
            </form>
            <Threat />
            <div className="ml-auto flex items-center gap-3 text-sm">
              <Clock /><Conn />
              <span className="hidden text-slate-300 sm:inline">{user?.name} <span className="rounded border border-line px-1 text-[10px] text-slate-400">{user?.role.replace('_', ' ')}</span></span>
              <button className="btn2" onClick={async () => { await logout(); router.replace('/login'); }}>Sign out</button>
            </div>
          </header>
          <main className="min-w-0 flex-1 p-3 md:p-4">
            {denied ? <div className="card text-sm text-slate-300">Your role ({user?.role}) does not have access to this page.</div> : <ErrorBoundary key={path}>{children}</ErrorBoundary>}
          </main>
        </div>
      </div>
    </RealtimeProvider>
  );
}
