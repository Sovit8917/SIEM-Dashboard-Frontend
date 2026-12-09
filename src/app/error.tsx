'use client';
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div role="alert" className="card max-w-md space-y-3 text-sm">
        <div className="font-medium text-red-300">Something went wrong</div>
        <div className="text-xs text-slate-400">{error.message}</div>
        <button className="btn" onClick={reset}>Reload view</button>
      </div>
    </div>
  );
}
