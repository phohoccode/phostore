'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  User,
  ShoppingBag,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
  Info,
  QrCode,
  Lock,
  Truck,
  Send,
} from 'lucide-react';
import { AdminOrder, PurchaseUiState, DeliveryUiState } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi } from '@/lib/formatters';
import {
  OrderStatusBadge,
  PurchaseStatusBadge,
  DeliveryStatusBadge,
} from './StatusBadge';

interface OrderDetailDrawerProps {
  order: AdminOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusChangeDemo?: (orderId: string, newStatus: AdminOrder['status']) => void;
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
  onStatusChangeDemo,
}: OrderDetailDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [demoActionFeedback, setDemoActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !order) return null;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(order.publicCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isReconciling = order.status === 'RECONCILING';
  const isFailed = order.status === 'PURCHASE_FAILED' || order.status === 'DELIVERY_FAILED';
  const isRefundPending = order.status === 'REFUND_PENDING';

  // Map or derive P05 purchase & delivery states
  const computedPurchaseState: PurchaseUiState =
    order.purchaseState ||
    (order.status === 'RECONCILING'
      ? 'RECONCILING'
      : order.status === 'PURCHASE_FAILED'
      ? 'PURCHASE_FAILED'
      : order.status === 'PENDING_PAYMENT'
      ? 'NOT_STARTED'
      : order.status === 'QUEUED'
      ? 'QUEUED'
      : order.status === 'PURCHASING'
      ? 'PURCHASING'
      : 'CONFIRMED');

  const computedDeliveryState: DeliveryUiState =
    order.deliveryState ||
    (order.status === 'DELIVERED'
      ? 'DELIVERED'
      : order.status === 'DELIVERING'
      ? 'DELIVERING'
      : order.status === 'DELIVERY_FAILED'
      ? 'DELIVERY_FAILED'
      : 'NOT_STARTED');

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-lg bg-white shadow-2xl flex flex-col border-l border-slate-200">
          {/* Header */}
          <div className="p-5 border-b border-slate-100 flex items-start justify-between bg-slate-50/50">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="font-mono text-base font-bold text-slate-900">
                  {order.publicCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Sao chép mã đơn"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {copied && (
                  <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                    Đã chép!
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatDateTimeVi(order.createdAt)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <OrderStatusBadge status={order.status} />
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết đơn hàng"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Demo feedback toast banner */}
            {demoActionFeedback && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start justify-between gap-2">
                <span>{demoActionFeedback}</span>
                <button
                  type="button"
                  onClick={() => setDemoActionFeedback(null)}
                  className="text-emerald-600 hover:text-emerald-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* RECONCILING Special Attention Banner */}
            {isReconciling && (
              <div className="rounded-2xl p-4 bg-amber-50/80 border border-amber-300 ring-1 ring-amber-200 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>Đơn hàng đang ở trạng thái Cần đối soát (RECONCILING)</span>
                </div>
                <p className="text-xs text-amber-800/90 leading-relaxed">
                  <strong>Nguyên tắc bất biến (P00 ARCHITECTURE):</strong> Worker không được tự ý retry lệnh POST sang nhà cung cấp SumiStore khi gặp lỗi timeout hoặc không chắc chắn về kết quả, để tránh trừ tiền kép (double debit).
                </p>
                <div className="p-3 rounded-xl bg-white/80 border border-amber-200 text-xs text-slate-700 space-y-1.5">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-amber-600" />
                    Hướng dẫn xử lý cho quản trị viên:
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-600">
                    <li>Đăng nhập cổng đối tác SumiStore và tra cứu theo mã đối tác: <code className="bg-amber-100/70 px-1 py-0.5 rounded font-mono text-[11px]">{order.supplierOrderId || order.publicCode}</code>.</li>
                    <li>Nếu SumiStore <strong>đã trừ tiền và xuất key</strong>: bấm cập nhật &quot;Xác nhận đã mua&quot;.</li>
                    <li>Nếu SumiStore <strong>chưa ghi nhận đơn</strong>: bấm &quot;Chuyển sang hoàn tiền&quot;.</li>
                  </ol>
                </div>

                {/* Simulated action buttons */}
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (onStatusChangeDemo) onStatusChangeDemo(order.id, 'DELIVERING');
                      setDemoActionFeedback('Mô phỏng: Đã chuyển đơn sang trạng thái Đang giao hàng (DELIVERING). Dữ liệu demo.');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-medium shadow-xs"
                  >
                    Mô phỏng: Đã mua thành công → Giao
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (onStatusChangeDemo) onStatusChangeDemo(order.id, 'REFUND_PENDING');
                      setDemoActionFeedback('Mô phỏng: Đã chuyển đơn sang Chờ duyệt hoàn tiền (REFUND_PENDING). Dữ liệu demo.');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-medium"
                  >
                    Mô phỏng: Huỷ và chờ hoàn tiền
                  </button>
                </div>
              </div>
            )}

            {/* DELIVERY_FAILED Operational Incident Banner */}
            {order.status === 'DELIVERY_FAILED' && (
              <div className="rounded-2xl p-4 bg-rose-50/90 border border-rose-300 ring-1 ring-rose-200 space-y-2.5">
                <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>Sự cố Giao hàng: Khách chặn bot Telegram (DELIVERY_FAILED)</span>
                </div>
                <p className="text-xs text-rose-900 leading-relaxed">
                  <strong>Nguyên tắc Vận hành P05:</strong> Key bản quyền đã được mua thành công từ SumiStore và đã lưu mã hóa trong cơ sở dữ liệu. <strong>TUYỆT ĐỐI KHÔNG mua lại đơn mới</strong> từ nhà cung cấp. Chỉ retry gửi lại tin nhắn bot sau khi khách đã mở chặn!
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (onStatusChangeDemo) onStatusChangeDemo(order.id, 'DELIVERED');
                      setDemoActionFeedback('Mô phỏng: Đã gửi lại tin nhắn bot Telegram thành công. Trạng thái chuyển sang DELIVERED.');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    Mô phỏng: Thử gửi lại tin Telegram (Retry Delivery)
                  </button>
                </div>
              </div>
            )}

            {/* Error reason note if failed */}
            {(isFailed || isRefundPending) && order.errorReason && (
              <div className="rounded-xl p-3.5 bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Lý do lỗi / Ghi chú kỹ thuật:
                </div>
                <p className="text-rose-700 font-mono text-[11px] bg-white/60 p-2 rounded border border-rose-100">
                  {order.errorReason}
                </p>
              </div>
            )}

            {/* Order summary card */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-slate-500" />
                Thông tin sản phẩm & thanh toán
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-start pb-2 border-b border-slate-100">
                  <div>
                    <div className="font-medium text-slate-800">{order.productTitle}</div>
                    <div className="text-slate-400 text-[11px]">Số lượng: {order.quantity}</div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-sm text-slate-900">
                      {formatCurrencyVnd(order.amountVnd)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div>
                    <span className="text-slate-400">Phương thức thanh toán:</span>
                    <p className="font-medium text-slate-800 flex items-center gap-1 mt-0.5">
                      <QrCode className="w-3.5 h-3.5 text-brand-600" />
                      payOS VietQR (Trong Bot)
                    </p>
                    <span className="text-[10px] text-amber-700 font-semibold bg-amber-50 px-1 rounded border border-amber-200">
                      Test-only
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Mã tham chiếu thanh toán:</span>
                    <p className="font-mono font-medium text-slate-800 mt-0.5">
                      {order.safePaymentRef || `PAYOS-TX-${order.publicCode.slice(-6)}`}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Trạng thái thanh toán:</span>
                    <p className="font-medium text-slate-700 mt-0.5">
                      {order.status === 'PENDING_PAYMENT' ? 'Chờ quét mã' : 'Đã nhận Webhook'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Mã yêu cầu SumiStore:</span>
                    <p className="font-mono font-medium text-slate-700 mt-0.5">{order.supplierOrderId || '—'}</p>
                  </div>
                </div>

                {/* Direct link to /payments */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Đối soát tín hiệu Webhook & Chữ ký SHA-256:
                  </span>
                  <Link
                    href={`/payments?search=${order.publicCode}`}
                    onClick={onClose}
                    className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                  >
                    Mở trang Thanh toán <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* P05 Fulfillment Status & Deep Link Card */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-brand-600" />
                  Tiến trình Vận hành Đơn (P05)
                </h4>
                <Link
                  href={`/fulfillment?order=${order.publicCode}`}
                  onClick={onClose}
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                >
                  Mở trang Vận hành <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[11px] block mb-1">Mua SumiStore:</span>
                  <PurchaseStatusBadge status={computedPurchaseState} />
                </div>
                <div>
                  <span className="text-slate-400 text-[11px] block mb-1">Giao qua Telegram:</span>
                  <DeliveryStatusBadge status={computedDeliveryState} />
                </div>
              </div>
            </div>

            {/* Customer details card */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <User className="w-4 h-4 text-slate-500" />
                Thông tin người mua
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Tên hiển thị:</span>
                  <span className="font-medium text-slate-800">{order.customerLabel}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Telegram Chat ID:</span>
                  <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                    {order.customerTgId || 'Chưa cung cấp'}
                  </code>
                </div>
              </div>
            </div>

            {/* Delivered content if completed */}
            {order.deliveredContent && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Nội dung đã giao cho khách
                </h4>
                <div className="p-2.5 rounded-xl bg-white border border-emerald-200 font-mono text-xs text-slate-800 break-all">
                  {order.deliveredContent}
                </div>
              </div>
            )}

            {/* Simulation Timeline */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Quy trình xử lý đơn hàng
              </h4>
              <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {(order.timeline && order.timeline.length > 0
                  ? order.timeline
                  : [
                      { step: 'Tạo đơn hàng', time: '19:00', status: 'completed' as const, note: undefined },
                      { step: 'Thanh toán VietQR', time: '19:01', status: 'completed' as const, note: undefined },
                      { step: 'Worker gọi SumiStore', time: '19:02', status: order.status === 'RECONCILING' ? ('failed' as const) : ('completed' as const), note: undefined },
                    ]
                ).map((tl, idx) => {
                  const isDone = tl.status === 'completed';
                  const isFail = tl.status === 'failed';
                  const isCurr = tl.status === 'current';

                  return (
                    <div key={idx} className="relative flex items-start gap-3">
                      <div
                        className={`absolute -left-5 mt-1 w-2.5 h-2.5 rounded-full ring-4 ring-white shrink-0 ${
                          isDone
                            ? 'bg-emerald-500'
                            : isFail
                            ? 'bg-rose-500'
                            : isCurr
                            ? 'bg-amber-500 animate-ping'
                            : 'bg-slate-300'
                        }`}
                      />
                      <div className="flex-1 space-y-0.5">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={`font-medium ${
                              isDone
                                ? 'text-slate-800'
                                : isFail
                                ? 'text-rose-700 font-semibold'
                                : isCurr
                                ? 'text-amber-800 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {tl.step}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">{tl.time}</span>
                        </div>
                        {tl.note && (
                          <p className="text-[11px] text-slate-500 bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                            {tl.note}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer note */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/60 text-center">
            <p className="text-[11px] text-slate-400">
              Chế độ P04 UI Prototype • Kênh thanh toán payOS VietQR trong Bot (Test-Only)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
