'use client';

import React from 'react';
import Link from 'next/link';
import {
  CreditCard,
  QrCode,
  Wallet,
  RefreshCw,
  AlertCircle,
  PlusCircle,
  CheckCircle2,
} from 'lucide-react';
import { StatusBadge } from '@/components/Badge';
import { formatVnd } from '@/lib/checkout-client';

interface CheckoutPaymentMethodSectionProps {
  paymentMethod: 'PAYOS_QR' | 'WALLET';
  onSelectPaymentMethod: (method: 'PAYOS_QR' | 'WALLET') => void;
  authenticated: boolean;
  walletBalance: number | null;
  isWalletLoading: boolean;
  isWalletInsufficient: boolean;
  payableAmount: number;
  onOpenTopup: () => void;
}

export function CheckoutPaymentMethodSection({
  paymentMethod,
  onSelectPaymentMethod,
  authenticated,
  walletBalance,
  isWalletLoading,
  isWalletInsufficient,
  payableAmount,
  onOpenTopup,
}: CheckoutPaymentMethodSectionProps) {
  return (
    <div className="pt-6 space-y-4">
      <div className="flex items-center gap-2 text-slate-900">
        <CreditCard className="h-4 w-4 text-brand-600" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
          Phương thức thanh toán
        </h3>
      </div>

      <div className="space-y-3">
        {/* Option 1: VietQR payOS */}
        <label
          onClick={() => onSelectPaymentMethod('PAYOS_QR')}
          className={`flex items-start gap-3.5 p-3.5 rounded-none border cursor-pointer transition ${
            paymentMethod === 'PAYOS_QR'
              ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-500'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <input
            type="radio"
            name="checkoutPaymentMethod"
            value="PAYOS_QR"
            checked={paymentMethod === 'PAYOS_QR'}
            onChange={() => onSelectPaymentMethod('PAYOS_QR')}
            className="form-choice mt-1"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2.5">
              <QrCode className="h-4 w-4 text-brand-600" />
              <span className="text-sm font-bold text-slate-900">Chuyển khoản VietQR</span>
              <StatusBadge tone="success" className="text-[10px]">
                Miễn phí
              </StatusBadge>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Tạo mã VietQR tự động chuẩn NAPAS 24/7. Quét mã bằng ứng dụng ngân hàng bất kỳ để hoàn tất.
            </p>
          </div>
        </label>

        {/* Option 2: Customer Wallet */}
        <label
          onClick={() => onSelectPaymentMethod('WALLET')}
          className={`flex items-start gap-3.5 p-3.5 rounded-none border cursor-pointer transition ${
            paymentMethod === 'WALLET'
              ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-500'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <input
            type="radio"
            name="checkoutPaymentMethod"
            value="WALLET"
            checked={paymentMethod === 'WALLET'}
            onChange={() => onSelectPaymentMethod('WALLET')}
            className="form-choice mt-1"
          />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Wallet className="h-4 w-4 text-brand-600 shrink-0" />
              <span className="text-sm font-bold text-slate-900">Số dư ví</span>
              {authenticated && walletBalance !== null && (
                <span className="inline-flex items-center h-5 text-xs font-semibold text-slate-700 bg-slate-100 px-2 rounded-none leading-none tabular-nums">
                  Khả dụng: {formatVnd(walletBalance)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Trừ trực tiếp từ số dư tài khoản của bạn, kích hoạt đơn hàng tức thì không cần chuyển khoản ngân hàng.
            </p>

            {/* Wallet status detail when selected */}
            {paymentMethod === 'WALLET' && (
              <div className="mt-3 pt-3 border-t border-slate-200/80">
                {!authenticated ? (
                  <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>Vui lòng đăng nhập để sử dụng số dư ví.</span>
                    <Link
                      href={`/login?returnUrl=${encodeURIComponent('/checkout')}`}
                      className="font-semibold text-brand-600 hover:underline"
                    >
                      Đăng nhập ngay
                    </Link>
                  </div>
                ) : isWalletLoading ? (
                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang kiểm tra số dư ví...</span>
                  </div>
                ) : isWalletInsufficient ? (
                  <div className="space-y-2">
                    <div className="text-xs text-rose-700 flex items-center gap-1.5 font-medium">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Số dư hiện tại ({formatVnd(walletBalance ?? 0)}) không đủ. Còn thiếu{' '}
                        <strong>{formatVnd(payableAmount - (walletBalance ?? 0))}</strong>.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenTopup();
                      }}
                      className="control inline-flex items-center gap-1.5 bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700 transition"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>
                        Nạp thêm {formatVnd(payableAmount - (walletBalance ?? 0))} vào ví
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-emerald-700 flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Số dư ví khả dụng ({formatVnd(walletBalance ?? 0)}) đủ để thanh toán đơn hàng này.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </label>
      </div>
    </div>
  );
}
