'use client';

import React from 'react';
import Link from 'next/link';
import { Send, ShieldCheck, Sparkles, Terminal } from 'lucide-react';

export function StorefrontFooter() {
  return (
    <footer className="border-t border-slate-200/80 bg-white pt-12 pb-8 text-slate-600">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 pb-10 border-b border-slate-100">
          {/* Brand & Mission */}
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-500 font-bold text-white shadow-sm shadow-brand-500/20">
                P
              </div>
              <span className="text-base font-bold tracking-tight text-slate-900">PhoStore</span>
              <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 border border-brand-200/60 uppercase">
                Digital Goods
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed max-w-sm">
              Nền tảng phân phối tài nguyên bản quyền số, công cụ lập trình và tài khoản dịch vụ chính hãng dành riêng cho Developer và cộng đồng công nghệ.
            </p>
            <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Bảo mật danh tính & Xác thực Supabase Auth</span>
            </div>
          </div>

          {/* Quick links */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Khám phá sản phẩm
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/products" className="hover:text-brand-600 transition">
                  Tất cả sản phẩm
                </Link>
              </li>
              <li>
                <Link href="/products?sort=newest" className="hover:text-brand-600 transition">
                  Sản phẩm mới nhất
                </Link>
              </li>
              <li>
                <Link href="/products?availability=AVAILABLE" className="hover:text-brand-600 transition">
                  Sản phẩm đang sẵn có
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Support */}
          <div className="md:col-span-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Hỗ trợ & Đồng bộ
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              Cần hỗ trợ đơn hàng hoặc tư vấn giải pháp bản quyền? Liên hệ trực tiếp qua kênh chính thức:
            </p>
            <div className="pt-1">
              <a
                href="https://t.me/phohoccode"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#229ED9] transition"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Hỗ trợ Telegram @phohoccode</span>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p className="text-center sm:text-left">© {new Date().getFullYear()} PhoStore. Bản quyền nội dung & phần mềm thuộc PhoStore.</p>
          <div className="flex flex-wrap justify-center sm:justify-end items-center gap-3 sm:gap-4 text-xs">
            <Link href="/" className="hover:text-slate-700 transition">
              Trang chủ
            </Link>
            <span>•</span>
            <Link href="/account" className="hover:text-slate-700 transition">
              Khu vực tài khoản
            </Link>
            <span>•</span>
            <Link href="/admin/login" className="hover:text-slate-700 transition">
              Quản trị viên
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
