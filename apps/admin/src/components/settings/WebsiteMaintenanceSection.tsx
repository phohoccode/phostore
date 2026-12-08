'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, ExternalLink, Save, ShieldAlert, Wrench, X } from 'lucide-react';
import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
  type WebsiteMaintenanceConfigDto,
  type WebsiteMaintenancePatch,
} from '@sumistore/contracts';
import { AdminConfirmDialog } from '@/components/AdminDialog';
import { StatusBadge } from '@/components/Badge';

function isoToLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localDatetimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toISOString();
}

export interface WebsiteMaintenanceSectionProps {
  config: WebsiteMaintenanceConfigDto;
  userRole: string | undefined;
  isSaving: boolean;
  onSave: (patch: WebsiteMaintenancePatch) => Promise<void>;
}

export function WebsiteMaintenanceSection({
  config,
  userRole,
  isSaving,
  onSave,
}: WebsiteMaintenanceSectionProps) {
  const [title, setTitle] = useState(config.title);
  const [message, setMessage] = useState(config.message);
  const [expectedEndLocal, setExpectedEndLocal] = useState(
    isoToLocalDatetimeInput(config.expectedEndAt),
  );
  const [confirmEnableOpen, setConfirmEnableOpen] = useState(false);

  useEffect(() => {
    setTitle(config.title);
    setMessage(config.message);
    setExpectedEndLocal(isoToLocalDatetimeInput(config.expectedEndAt));
  }, [config.title, config.message, config.expectedEndAt]);

  const isOwner = userRole === 'owner' || userRole === 'OWNER';
  const normalizedExpectedIso = localDatetimeInputToIso(expectedEndLocal);
  const hasContentChanges =
    title.trim() !== config.title.trim() ||
    message.trim() !== config.message.trim() ||
    (normalizedExpectedIso ?? null) !== (config.expectedEndAt ?? null);

  const buildPatch = (enabled: boolean): WebsiteMaintenancePatch => ({
    enabled,
    title: title.trim() || DEFAULT_WEBSITE_MAINTENANCE_TITLE,
    message: message.trim() || DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
    expectedEndAt: normalizedExpectedIso,
  });

  const handleSwitchClick = () => {
    if (!isOwner || isSaving) return;
    if (!config.enabled) {
      setConfirmEnableOpen(true);
      return;
    }
    void onSave(buildPatch(false));
  };

  const handleConfirmEnable = async () => {
    await onSave(buildPatch(true));
    setConfirmEnableOpen(false);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || isSaving) return;
    await onSave(buildPatch(config.enabled));
  };

  return (
    <section aria-labelledby="settings-section-website-maintenance" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="settings-section-website-maintenance"
          className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Bảo trì trang web khách hàng
        </h2>
        <a
          href="/maintenance?preview=1"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-brand-400 hover:underline"
        >
          <span>Xem trước trang bảo trì</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div
        className={`bg-white dark:bg-slate-900 border rounded-none divide-y divide-slate-100 dark:divide-slate-800 ${
          config.enabled
            ? 'border-amber-300 dark:border-amber-700/80'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Top Toggle Header */}
        <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Wrench
                className={`w-4 h-4 shrink-0 ${
                  config.enabled
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Chế độ bảo trì Website
              </span>
              <StatusBadge tone="info">Chỉ Website khách hàng</StatusBadge>
              <StatusBadge tone={config.enabled ? 'warning' : 'success'}>
                {config.enabled ? 'Đang bật bảo trì' : 'Đang mở bình thường'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Hiển thị màn hình bảo trì (HTTP 503) và chặn đặt hàng/API khách trên Website. Khu vực{' '}
              <code className="font-mono text-[11px]">/admin</code>, các trang chính sách pháp lý (
              <code className="font-mono text-[11px]">/policies/*</code>), webhook thanh toán và Bot
              Telegram vẫn hoạt động bình thường. Admin đang đăng nhập được tự động đi qua để kiểm
              tra storefront.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            aria-label="Bật tắt chế độ bảo trì website khách hàng"
            onClick={handleSwitchClick}
            disabled={!isOwner || isSaving}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              config.enabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4 w-4 rounded-none bg-white transition-transform ${
                config.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Active Warning Strip */}
        {config.enabled && (
          <div className="px-4 sm:px-5 py-3 bg-amber-50/80 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>Website khách hàng đang tạm đóng bảo trì.</strong> Khách truy cập sẽ nhận
                màn hình bảo trì (HTTP 503); bạn có thể mở trực tiếp trang chủ để kiểm tra với quyền
                Admin.
              </span>
            </div>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline underline-offset-4 hover:text-amber-950 dark:hover:text-amber-100 shrink-0"
            >
              Mở Storefront (Admin Bypass) →
            </a>
          </div>
        )}

        {/* Content Customization Form */}
        <form onSubmit={handleSaveDetails} className="p-4 sm:px-5 space-y-4">
          {!isOwner && (
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Chỉ tài khoản Chủ cửa hàng (<strong>OWNER</strong>) mới có quyền thay đổi chế độ bảo
                trì Website.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="website-maintenance-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Tiêu đề hiển thị trên trang bảo trì
              </label>
              <input
                id="website-maintenance-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!isOwner || isSaving}
                placeholder={DEFAULT_WEBSITE_MAINTENANCE_TITLE}
                className="w-full h-9 px-3 rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
              <div className="text-[11px] text-slate-400 text-right tabular-nums">
                {title.length}/120
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="website-maintenance-expected-end"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Thời gian dự kiến mở lại (tùy chọn)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="website-maintenance-expected-end"
                    type="datetime-local"
                    value={expectedEndLocal}
                    onChange={(e) => setExpectedEndLocal(e.target.value)}
                    disabled={!isOwner || isSaving}
                    className="w-full h-9 pl-9 pr-3 rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                  />
                </div>
                {expectedEndLocal && (
                  <button
                    type="button"
                    onClick={() => setExpectedEndLocal('')}
                    disabled={!isOwner || isSaving}
                    title="Xóa thời gian dự kiến"
                    className="h-9 px-2.5 rounded-none border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Chỉ hiển thị mốc giờ &amp; đếm ngược tham khảo cho khách; không tự động tắt bảo trì
                khi hết giờ.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="website-maintenance-message"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Thông điệp chi tiết gửi khách hàng
            </label>
            <textarea
              id="website-maintenance-message"
              rows={3}
              maxLength={600}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={!isOwner || isSaving}
              placeholder={DEFAULT_WEBSITE_MAINTENANCE_MESSAGE}
              className="w-full px-3 py-2 rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:border-brand-500 disabled:opacity-60"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Kênh liên hệ hỗ trợ (Telegram, Email, Hotline...) sẽ tự động hiển thị kèm theo.</span>
              <span className="tabular-nums">{message.length}/600</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!isOwner || isSaving || !hasContentChanges}
              className="h-9 px-4 rounded-none bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu nội dung bảo trì'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Confirmation Dialog before enabling Maintenance Mode */}
      <AdminConfirmDialog
        isOpen={confirmEnableOpen}
        onClose={() => setConfirmEnableOpen(false)}
        onConfirm={handleConfirmEnable}
        intent="warning"
        title="Xác nhận bật chế độ bảo trì Website?"
        description="Khách hàng truy cập website sẽ lập tức nhìn thấy trang bảo trì (HTTP 503) và không thể đặt đơn mới trên Web cho tới khi bạn tắt thủ công."
        confirmText="Bật bảo trì ngay"
        cancelText="Hủy bỏ"
        isLoading={isSaving}
        details={
          <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 text-slate-600 dark:text-slate-300">
            <div>
              • <strong>Bị khóa:</strong> Trang chủ, danh mục, giỏ hàng, thanh toán, tài khoản khách
              và API khách trên Website.
            </div>
            <div>
              • <strong>Vẫn hoạt động:</strong> Khu vực <code>/admin</code>, trang chính sách pháp
              lý (<code>/policies/*</code>, <code>/support/complaints</code>), webhook thanh toán
              payOS và Bot Telegram.
            </div>
            <div>
              • <strong>Admin Bypass:</strong> Tài khoản Admin đang đăng nhập vẫn xem được storefront
              kèm thanh cảnh báo nổi.
            </div>
          </div>
        }
      />
    </section>
  );
}
