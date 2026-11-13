'use client';

import React, { Suspense } from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { CustomerAuthCard } from '@/components/customer-auth/customer-auth-card';
import { LoginForm } from '@/components/customer-auth/login-form';
import { Loader2 } from 'lucide-react';

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col">
      <CustomerHeader />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 py-10 sm:py-16">
        <Suspense
          fallback={
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-card flex flex-col items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-brand-500 mb-3" />
              <p className="text-xs text-slate-500">Đang tải biểu mẫu đăng nhập...</p>
            </div>
          }
        >
          <CustomerAuthCard
            title="Đăng nhập PhoStore"
            subtitle="Truy cập kho tài nguyên và quản lý đơn hàng của bạn."
          >
            <LoginForm />
          </CustomerAuthCard>
        </Suspense>
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-6 text-center text-xs text-slate-400">
        <p>© PhoStore. Nền tảng phân phối tài nguyên số dành cho nhà phát triển.</p>
      </footer>
    </div>
  );
}
