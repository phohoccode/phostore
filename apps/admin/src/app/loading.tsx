export default function CustomerLoading() {
  return (
    <main className="min-h-screen bg-surface-bg flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-subtle" role="status">
        <div className="h-3 w-24 rounded bg-slate-200 animate-pulse" />
        <div className="mt-4 h-8 w-3/4 rounded bg-slate-200 animate-pulse" />
        <div className="mt-3 h-4 w-full rounded bg-slate-100 animate-pulse" />
      </div>
    </main>
  );
}
