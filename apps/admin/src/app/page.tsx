import Link from 'next/link';

export const dynamic = 'force-static';

export default function CustomerHomePage() {
  return (
    <main className="min-h-screen bg-surface-bg text-slate-900 flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-subtle">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">PhoStore</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">Cửa hàng đang được chuẩn bị</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Trang khách hàng sẽ được hoàn thiện trong phiên bản tiếp theo.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-flex items-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Đăng nhập quản trị
        </Link>
      </div>
    </main>
  );
}
