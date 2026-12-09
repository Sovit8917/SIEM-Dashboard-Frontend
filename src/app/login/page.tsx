'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '@/lib/api';
import { Err } from '@/components/ui';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email, password); router.replace('/'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Login failed'); }
    finally { setBusy(false); }
  }
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-line bg-[#070d1c] lg:block">
        <svg className="absolute inset-0 h-full w-full opacity-60" aria-hidden="true">
          <defs><pattern id="g" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M36 0H0V36" fill="none" stroke="#12203f" strokeWidth="1" /></pattern></defs>
          <rect width="100%" height="100%" fill="url(#g)" />
        </svg>
        <div className="relative flex h-full flex-col justify-end p-12">
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight text-slate-50">Every event, alert and incident in one operations view.</h2>
          <p className="mt-3 max-w-md text-sm text-slate-400">Live ingestion rate, detections mapped to MITRE ATT&CK, and AI-assisted investigation, all read from your own database.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-4">
        <form onSubmit={submit} className="card w-full max-w-sm space-y-4 !p-6">
          <div><h1 className="text-xl font-semibold text-slate-50">Sign in</h1><p className="text-sm text-slate-400">SOC Command Center</p></div>
          <Err msg={error} />
          <div><label htmlFor="email" className="mb-1 block text-xs text-slate-400">Email</label>
            <input id="email" className="inp" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
          <div><label htmlFor="pw" className="mb-1 block text-xs text-slate-400">Password</label>
            <input id="pw" className="inp" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
          <button className="btn w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}
