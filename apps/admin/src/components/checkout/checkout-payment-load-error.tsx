'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, ShieldAlert, AlertTriangle, XCircle, RefreshCw } from 'lucide-react';

interface CheckoutPaymentLoadErrorProps {
  token: string;
  error: string;
  errorCode: string | null;
  errorStatus: number | null;
  onRefresh: () => void;
}

export function CheckoutPaymentLoadError({
  token,
  error,
  errorCode,
  errorStatus,
  onRefresh,
}: CheckoutPaymentLoadErrorProps) {
  const isAuthRequired = errorStatus === 401 || errorCode === 'CUSTOMER_AUTH_REQUIRED';
  const isPermissionDenied = errorStatus === 403 || errorCode === 'CUSTOMER_PERMISSION_DENIED';
  const isNotFound = errorStatus === 404 || errorCode === 'PAYMENT_NOT_FOUND';
  const isNetworkOrUnavailable =
    errorStatus === 503 || errorCode === 'WEBSITE_CHECKOUT_UNAVAILABLE';

  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 font-sans">
      <div className="text-center py-12 space-y-5">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-none ${
            isAuthRequired || isNetworkOrUnavailable
              ? 'bg-amber-50 text-amber-600'
              : 'bg-rose-50 text-rose-600'
          }`}
        >
          {isAuthRequired ? (
            <Lock className="h-7 w-7" />
          ) : isPermissionDenied ? (
            <ShieldAlert className="h-7 w-7" />
          ) : isNetworkOrUnavailable ? (
            <AlertTriangle className="h-7 w-7" />
          ) : (
            <XCircle className="h-7 w-7" />
          )}
        </div>

        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isAuthRequired
              ? 'Yêu cầu đăng nhập tài khoản'
              : isPermissionDenied
                ? 'Từ chối quyền truy cập'
                : isNotFound
                  ? 'Không tìm thấy thông tin thanh toán'
                  : isNetworkOrUnavailable
                    ? 'Không thể kết nối thanh toán'
                    : 'Lỗi tải phiên thanh toán'}
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
            {isAuthRequired
              ? 'Vui lòng đăng nhập tài khoản để xem thông tin thanh toán và nhận sản phẩm.'
              : isPermissionDenied
                ? 'Phiên thanh toán này thuộc về tài khoản khác. Vui lòng đăng nhập đúng tài khoản đã đặt mua.'
                : isNotFound
                  ? 'Mã giao dịch không tồn tại, đã hết hạn hoặc bạn không có quyền truy cập vào phiên thanh toán này.'
                  : isNetworkOrUnavailable
                    ? 'Hệ thống thanh toán đang bận hoặc gián đoạn kết nối. Vui lòng thử tải lại hoặc liên hệ hỗ trợ.'
                    : error}
          </p>
        </div>

        <div className="space-y-3 pt-2">
          {isAuthRequired ? (
            <Link
              href={`/login?returnUrl=${encodeURIComponent(`/checkout/${token}`)}`}
              className="control inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <Lock className="h-4 w-4" />
              <span>Đăng nhập tài khoản</span>
            </Link>
          ) : isPermissionDenied ? (
            <Link
              href="/account/orders"
              className="control inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <span>Xem đơn hàng của tôi</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onRefresh}
              className="control inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Thử tải lại</span>
            </button>
          )}

          <Link
            href="/products"
            className="control inline-flex w-full items-center justify-center gap-2 border border-slate-200 bg-white px-5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <span>Xem danh mục sản phẩm</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
