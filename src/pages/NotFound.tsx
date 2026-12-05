import { Link } from 'react-router';

export function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center font-mono">
      <span className="text-xs font-semibold uppercase tracking-widest text-accent">
        (\(\ bunqueue
      </span>
      <h1 className="text-5xl font-bold text-cyan tnum">404</h1>
      <p className="text-xs text-muted">This page does not exist.</p>
      <Link
        to="/"
        className="mt-1 rounded-md border border-line-cyan bg-surface-active px-4 py-2 text-xs font-semibold text-cyan transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60"
      >
        Back to Overview
      </Link>
    </div>
  );
}
