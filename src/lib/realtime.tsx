'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_ORIGIN, tokens } from './api';

export type RtState = 'connecting' | 'connected' | 'disconnected';
export interface LiveStats { at: string; eventsLastMinute: number; eventsLast10s?: number; epsLast10s?: number; epsLast60s?: number; openAlerts: Record<string, number>; openIncidents: number }
export interface LiveSample { id: string; at: number; timestamp: string; eventType: string; severity: string; sourceIp: string | null; hostname: string | null; username: string | null; message: string }
export interface HistoryPoint { at: number; eps: number; total: number; CRITICAL: number; HIGH: number; MEDIUM: number; LOW: number; INFO: number; incidents: number }
export interface FeedItem { id: string; at: number; kind: string; title: string; severity?: string; href?: string }

interface Ctx {
  state: RtState; stats: LiveStats | null; feed: FeedItem[]; history: HistoryPoint[]; events: LiveSample[];
  subscribe: (event: string, fn: (payload: any) => void) => () => void;
}
const RealtimeCtx = createContext<Ctx>({ state: 'disconnected', stats: null, feed: [], history: [], events: [], subscribe: () => () => {} });
export const useRealtime = () => useContext(RealtimeCtx);

const EVENTS = ['logs:ingested', 'alert:new', 'alert:updated', 'incident:new', 'incident:updated', 'ai:analysis', 'stats:live', 'system:sample'];

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RtState>('connecting');
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [events, setEvents] = useState<LiveSample[]>([]);
  const listeners = useRef(new Map<string, Set<(p: any) => void>>());

  const push = useCallback((item: Omit<FeedItem, 'id' | 'at'>) => {
    setFeed((f) => [{ ...item, id: Math.random().toString(36).slice(2), at: Date.now() }, ...f].slice(0, 100));
  }, []);

  useEffect(() => {
    const socket: Socket = io(API_ORIGIN, {
      // Function form: a fresh access token is read on every (re)connect, since the server drops sockets at token expiry.
      auth: (cb) => cb({ token: tokens.access() || '' }),
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 10000,
    });
    socket.on('connect', () => setState('connected'));
    socket.on('disconnect', () => setState('disconnected'));
    socket.on('connect_error', () => setState('disconnected'));
    for (const ev of EVENTS) {
      socket.on(ev, (p: any) => {
        if (ev === 'stats:live') {
          setStats(p);
          const o = p?.openAlerts || {};
          // eventsLastMinute is a trailing-60s count sampled every 5s, so /60 is the trailing events-per-second rate.
          setHistory((h) => [...h, { at: Date.now(), eps: Number(((p?.eventsLastMinute ?? 0) / 60).toFixed(2)), total: p?.eventsLastMinute ?? 0, CRITICAL: o.CRITICAL || 0, HIGH: o.HIGH || 0, MEDIUM: o.MEDIUM || 0, LOW: o.LOW || 0, INFO: o.INFO || 0, incidents: p?.openIncidents ?? 0 }].slice(-180));
        } else if (ev === 'logs:ingested') {
          push({ kind: 'logs', title: `${p?.count ?? 0} log events ingested` });
          const sample: LiveSample[] = (Array.isArray(p?.sample) ? p.sample : []).map((e: any) => ({ id: String(e.id), at: Date.now(), timestamp: e.timestamp, eventType: e.eventType, severity: e.severity, sourceIp: e.sourceIp ?? null, hostname: e.hostname ?? null, username: e.username ?? null, message: String(e.message ?? '') }));
          if (sample.length) setEvents((cur) => [...sample, ...cur].slice(0, 200));
        }
        else if (ev === 'alert:new') push({ kind: 'alert', title: `New alert: ${p?.title}`, severity: p?.severity, href: '/alerts' });
        else if (ev === 'alert:updated') push({ kind: 'alert', title: `Alert updated: ${p?.title ?? p?.id} (${p?.status ?? ''})`, severity: p?.severity, href: '/alerts' });
        else if (ev === 'incident:new') push({ kind: 'incident', title: `New incident #${p?.number}: ${p?.title}`, severity: p?.severity, href: p?.id ? `/incidents/${p.id}` : '/incidents' });
        else if (ev === 'incident:updated') push({ kind: 'incident', title: `Incident ${p?.number ? '#' + p.number + ' ' : ''}${p?.title ?? ''} → ${p?.status ?? 'updated'}`, severity: p?.severity, href: p?.id ? `/incidents/${p.id}` : '/incidents' });
        else if (ev === 'ai:analysis') push({ kind: 'ai', title: `AI analysis: ${p?.result?.threatType ?? 'completed'}`, severity: p?.result?.severity });
        listeners.current.get(ev)?.forEach((fn) => fn(p));
      });
    }
    return () => { socket.disconnect(); };
  }, [push]);

  const subscribe = useCallback((event: string, fn: (p: any) => void) => {
    const m = listeners.current;
    if (!m.has(event)) m.set(event, new Set());
    m.get(event)!.add(fn);
    return () => { m.get(event)?.delete(fn); };
  }, []);

  return <RealtimeCtx.Provider value={{ state, stats, feed, history, events, subscribe }}>{children}</RealtimeCtx.Provider>;
}

/** Run `fn` (debounced) whenever any of the given realtime events arrive. */
export function useLiveRefresh(events: string[], fn: () => void, delay = 1000) {
  const { subscribe } = useRealtime();
  const ref = useRef(fn);
  ref.current = fn;
  const key = events.join(',');
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const trigger = () => { clearTimeout(t); t = setTimeout(() => ref.current(), delay); };
    const offs = key.split(',').map((e) => subscribe(e, trigger));
    return () => { clearTimeout(t); offs.forEach((o) => o()); };
  }, [key, subscribe, delay]);
}
