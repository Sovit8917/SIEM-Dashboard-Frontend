import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card space-y-3 text-center text-sm"><div className="text-slate-300">This page does not exist.</div><Link className="btn inline-block" href="/">Back to dashboard</Link></div>
    </div>
  );
}
