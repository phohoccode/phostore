'use client';

import React, { useState } from 'react';
import type { VuaviaSalesApproval } from '@sumistore/contracts';
import { ModalDialog } from './ModalDialog';

export function VuaviaSalesApprovalDialog({
  busy,
  onClose,
  onApprove,
  error,
}: {
  busy: boolean;
  onClose: () => void;
  onApprove: (approval: VuaviaSalesApproval) => Promise<void>;
  error?: string | null;
}) {
  const [currencyConfirmed, setCurrencyConfirmed] = useState(false);
  const [purchaseConfirmed, setPurchaseConfirmed] = useState(false);
  const [reference, setReference] = useState('');
  return (
    <ModalDialog
      label="Phê duyệt bật bán Vuavia"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="flex h-full overflow-y-auto bg-slate-900/60 p-4">
        <form
          className="m-auto w-full max-w-lg shrink-0 space-y-4 rounded-none border border-slate-200 dark:border-slate-800 bg-white p-5 text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && currencyConfirmed && purchaseConfirmed && reference.trim().length >= 10)
              void onApprove({
                currency: 'VND',
                confirmedNonIdempotentPurchase: true,
                verificationReference: reference.trim(),
              });
          }}
        >
          <h2 className="text-lg font-semibold">Phê duyệt bật bán Vuavia</h2>
          <p className="text-slate-600 dark:text-slate-400">
            Khi khách thanh toán thành công, cửa hàng có thể dùng tiền ví Vuavia để nhập hàng. Xác
            nhận lần đầu bằng thông tin bạn đã kiểm tra với Vuavia.
          </p>
          <label className="flex items-start gap-3">
            <input
              data-dialog-initial-focus
              type="checkbox"
              checked={currencyConfirmed}
              onChange={(e) => setCurrencyConfirmed(e.target.checked)}
              disabled={busy}
              required
              className="form-choice mt-1"
            />
            <span>
              Tôi đã xác nhận giá sản phẩm, số dư và tổng tiền đơn của Vuavia đều là VND, không cần
              quy đổi.
            </span>
          </label>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={purchaseConfirmed}
              onChange={(e) => setPurchaseConfirmed(e.target.checked)}
              disabled={busy}
              required
              className="form-choice mt-1"
            />
            <span>
              Tôi đồng ý bật mua thật. Nếu mất kết nối sau khi gửi mua, hệ thống dừng đơn để đối
              soát và không tự mua lại.
            </span>
          </label>
          <div className="space-y-1.5">
            <label htmlFor="vuavia-verification-reference" className="block font-medium">
              Thông tin xác nhận từ Vuavia
            </label>
            <textarea
              id="vuavia-verification-reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required
              minLength={10}
              maxLength={500}
              disabled={busy}
              rows={3}
              placeholder="Mã yêu cầu hỗ trợ, thông tin đối chiếu, ngày xác nhận…"
              aria-describedby="vuavia-reference-help"
              className="form-textarea w-full border border-slate-300 bg-transparent px-2 dark:border-slate-700"
            />
            <p id="vuavia-reference-help" className="text-xs text-slate-500 dark:text-slate-400">
              10–500 ký tự. Không nhập mã kết nối (API key), mật khẩu hoặc dữ liệu tài khoản khách.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="control border border-slate-300 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 dark:border-slate-700 justify-center"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={
                busy || !currencyConfirmed || !purchaseConfirmed || reference.trim().length < 10
              }
              className="control bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 justify-center"
            >
              {busy ? 'Đang kiểm tra…' : 'Phê duyệt và bật'}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
}
