'use client';

import React, { useState, useEffect } from 'react';
import { X, DollarSign, TrendingUp, AlertTriangle, CheckCircle, Info } from 'lucide-react';
import { AdminProduct } from '@/types/dashboard-view';
import { formatCurrencyVnd } from '@/lib/formatters';

interface ProductPriceDrawerProps {
  product: AdminProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSavePrice: (productId: string, newPriceVnd: number) => void;
}

export function ProductPriceDrawer({
  product,
  isOpen,
  onClose,
  onSavePrice,
}: ProductPriceDrawerProps) {
  const [priceInput, setPriceInput] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      setPriceInput(product.salePriceVnd.toString());
      setError(null);
      setFeedback(null);
    }
  }, [product]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !product) return null;

  const currentPrice = product.salePriceVnd;
  const cost = product.supplierCostVnd || 0;
  const numericInput = parseInt(priceInput, 10);
  const isValidNumber = !isNaN(numericInput) && numericInput > 0;
  const profitMargin = isValidNumber ? numericInput - cost : 0;
  const profitMarginPercent = isValidNumber && numericInput > 0 ? ((profitMargin / numericInput) * 100).toFixed(1) : '0';
  const isLossMaking = isValidNumber && numericInput <= cost;

  const handlePriceChange = (val: string) => {
    // Only accept numeric digits
    const cleaned = val.replace(/\D/g, '');
    setPriceInput(cleaned);

    const num = parseInt(cleaned, 10);
    if (!cleaned) {
      setError('Vui lòng nhập giá bán');
    } else if (isNaN(num) || num <= 0) {
      setError('Giá bán mục tiêu phải là số nguyên dương lớn hơn 0');
    } else {
      setError(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidNumber) {
      setError('Giá bán không hợp lệ. Vui lòng nhập số nguyên dương lớn hơn 0.');
      return;
    }

    onSavePrice(product.id, numericInput);
    setFeedback(`Đã cập nhật giá giả lập thành công: ${formatCurrencyVnd(numericInput)}. (Chỉ thay đổi dữ liệu demo)`);
    setTimeout(() => {
      onClose();
    }, 1400);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col border-l border-slate-200">
          {/* Header */}
          <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Điều chỉnh giá bán (Demo)
              </h3>
              <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                {product.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng form chỉnh giá"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
            {feedback && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2 animate-fade-in">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{feedback}</span>
              </div>
            )}

            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 text-xs text-amber-800 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                <strong>Giai đoạn P01:</strong> Thao tác chỉnh sửa giá chỉ lưu trên bộ nhớ cục bộ (Local State) của trình duyệt. Không gọi API ghi vào cơ sở dữ liệu.
              </p>
            </div>

            {/* Product Meta */}
            <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Danh mục:</span>
                <span className="font-medium text-slate-800">{product.categoryName}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Giá vốn SumiStore:</span>
                <span className="font-semibold text-slate-900">
                  {formatCurrencyVnd(cost)}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Giá bán hiện tại:</span>
                <span className="font-semibold text-slate-900">
                  {formatCurrencyVnd(currentPrice)}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500">Tồn kho khả dụng:</span>
                <span className="font-medium text-slate-700">
                  {product.availableStock !== null ? `${product.availableStock} sản phẩm` : 'Vô hạn / Theo yêu cầu'}
                </span>
              </div>
            </div>

            {/* Price Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="new-price-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider"
              >
                Giá bán mới (VND) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="new-price-input"
                  type="text"
                  inputMode="numeric"
                  value={priceInput}
                  onChange={(e) => handlePriceChange(e.target.value)}
                  placeholder="Ví dụ: 290000"
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm font-semibold text-slate-900 focus:bg-white focus:border-brand-500 transition-colors ${
                    error ? 'border-rose-300 bg-rose-50/30' : 'border-slate-300 bg-white'
                  }`}
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  ₫
                </span>
              </div>
              {error ? (
                <p className="text-[11px] text-rose-600 font-medium">{error}</p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Định dạng: {formatCurrencyVnd(numericInput || 0)}
                </p>
              )}
            </div>

            {/* Margin Calculation Preview */}
            <div className="space-y-3 p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wider">
                <TrendingUp className="w-4 h-4 text-brand-600" />
                Dự phóng biên lợi nhuận
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 text-[11px]">Lợi nhuận gộp/đơn:</span>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      profitMargin > 0
                        ? 'text-brand-700'
                        : profitMargin === 0
                        ? 'text-slate-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {formatCurrencyVnd(profitMargin)}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 text-[11px]">Tỷ suất lợi nhuận:</span>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      Number(profitMarginPercent) > 0
                        ? 'text-brand-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {profitMarginPercent}%
                  </div>
                </div>
              </div>

              {isLossMaking && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Cảnh báo: Giá bán mới thấp hơn hoặc bằng giá vốn ({formatCurrencyVnd(cost)}). Bạn đang chịu lỗ khi khách đặt mua!
                  </span>
                </div>
              )}
            </div>

            {/* Quick Price Suggestions */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-slate-400 font-medium">Gợi ý tỷ suất:</span>
              <div className="flex flex-wrap gap-2">
                {[15, 20, 25, 30].map((margin) => {
                  const targetPrice = Math.round((cost / (1 - margin / 100)) / 1000) * 1000;
                  return (
                    <button
                      key={margin}
                      type="button"
                      onClick={() => handlePriceChange(targetPrice.toString())}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:border-slate-300"
                    >
                      +{margin}% ({formatCurrencyVnd(targetPrice)})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Actions */}
            <div className="pt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={!isValidNumber}
                className="flex-1 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                Lưu giá (Demo)
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

