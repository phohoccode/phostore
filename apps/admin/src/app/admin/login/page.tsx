import React, { Suspense } from 'react';
import Image from 'next/image';
import { LoginForm } from '@/components/LoginForm';

function PhoStoreLogo() {
  return (
    <div className="flex items-center gap-3">
      <Image
        src="/icons/icon-192x192.png"
        alt=""
        width={40}
        height={40}
        priority
        className="size-10 rounded-none"
      />
      <span className="text-lg font-bold tracking-tight">PhoStore</span>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="relative z-10 grid min-h-dvh bg-white dark:bg-slate-950 lg:grid-cols-[45%_55%]">
      <section
        aria-labelledby="admin-brand-heading"
        className="relative hidden grid-rows-[auto_1fr_auto] gap-12 overflow-hidden bg-brand-100 px-12 py-10 text-brand-950 dark:bg-brand-950 dark:text-brand-50 lg:grid xl:px-16 xl:py-12"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 h-64 w-72 bg-[radial-gradient(circle,currentColor_1px,transparent_1.25px)] bg-[length:16px_16px] text-brand-800/20 [mask-image:linear-gradient(135deg,transparent_15%,black)] dark:text-brand-300/25"
        />
        <PhoStoreLogo />
        <div className="relative self-center">
          <h2 id="admin-brand-heading" className="text-4xl font-semibold leading-[1.24] tracking-tight xl:text-5xl">
            Quản lý tập trung.
            <br />
            Vận hành hiệu quả.
          </h2>
          <p className="mt-5 max-w-[19rem] text-[15px] leading-7 text-brand-800 dark:text-brand-200">
            Nền tảng quản trị bán hàng và vận hành dành cho PhoStore.
          </p>
        </div>
        <footer className="relative text-xs font-medium text-brand-800 dark:text-brand-200">© PhoStore</footer>
      </section>

      <section className="flex min-w-0 flex-col px-5 py-8 sm:px-6 sm:py-12 lg:py-10">
        <div className="mx-auto w-full max-w-[26rem] text-slate-900 dark:text-slate-100 lg:hidden">
          <PhoStoreLogo />
        </div>
        <div className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center pt-10 lg:pt-0">
          <header className="mb-8">
            <p className="text-xs font-semibold tracking-[0.16em] text-brand-700 dark:text-brand-300">
              PHOSTORE ADMIN CONSOLE
            </p>
            <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-tight text-slate-900 dark:text-slate-100 sm:text-[32px]">
              Chào mừng trở lại
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
              Đăng nhập để tiếp tục quản lý hệ thống.
            </p>
          </header>
          <Suspense
            fallback={
              <div aria-busy="true" role="status" className="min-h-[21.5rem] space-y-5">
                <span className="sr-only">Đang tải biểu mẫu đăng nhập</span>
                {[0, 1].map((row) => (
                  <div key={row} className="space-y-2 animate-pulse">
                    <div className="h-5 w-32 rounded-none bg-slate-100 dark:bg-slate-800" />
                    <div className="form-field h-12 bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
                <div className="h-5 w-40 animate-pulse rounded-none bg-slate-100 dark:bg-slate-800" />
                <div className="control-large w-full animate-pulse bg-slate-100 dark:bg-slate-800" />
              </div>
            }
          >
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
