import Link from 'next/link';

export const dynamic = 'force-static';

export default function CustomerLoginPage() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <h1 className="text-2xl font-semibold text-slate-900">Đăng nhập PhoStore</h1>
        <p className="mt-2 text-sm text-slate-600">Giao diện tài khoản khách hàng đang được kết nối với Auth.</p>
        <div className="mt-6 flex flex-col gap-3 text-sm">
          <Link className="rounded-lg bg-emerald-600 px-4 py-3 text-center font-medium text-white" href="/register">Tạo tài khoản</Link>
          <Link className="rounded-lg border border-slate-200 px-4 py-3 text-center text-slate-700" href="/admin/login">Đăng nhập quản trị</Link>
        </div>
      </section>
    </main>
  );
}
