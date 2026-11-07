'use client';

import React from 'react';
import { Send, CheckCircle2, AlertCircle, HelpCircle, Loader2, RefreshCw } from 'lucide-react';
import { BotCommandsDto } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';

interface BotSyncCardProps {
  commandsDto: BotCommandsDto | null;
  currentRevision: number;
  isSyncing: boolean;
  onSync: () => Promise<void>;
  isOwner: boolean;
}

export function BotSyncCard({
  commandsDto,
  currentRevision,
  isSyncing,
  onSync,
  isOwner,
}: BotSyncCardProps) {
  const sync = commandsDto?.sync;
  const status = sync?.status ?? 'UNKNOWN';
  const syncedRevision = sync?.revision ?? null;
  const checkedAt = sync?.checkedAt ? formatShortDateTimeVi(sync.checkedAt) : 'Chưa có';

  const isUpToDate = status === 'SYNCED' && syncedRevision === currentRevision;

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left info */}
        <div className="space-y-1.5 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Đồng bộ Menu lệnh Telegram
            </h3>

            {/* Sync Status Badge */}
            {status === 'SYNCED' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Đã đồng bộ</span>
              </span>
            ) : status === 'FAILED' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>Đồng bộ thất bại</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                <span>Chưa đồng bộ</span>
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
            Cập nhật danh sách 9 lệnh quản lý và mô tả trực tiếp lên Telegram API (<code className="text-slate-700 font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">setMyCommands</code>). Giúp khách hàng nhìn thấy menu gợi ý khi gõ dấu <code className="text-slate-700 font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">/</code> trên Telegram.
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-400">
            <span>
              Phiên bản nội dung: <strong className="text-slate-700">v{currentRevision}</strong>
            </span>
            <span>•</span>
            <span>
              Phiên bản đã đồng bộ Telegram: <strong className="text-slate-700">{syncedRevision !== null ? `v${syncedRevision}` : 'Chưa'}</strong>
            </span>
            <span>•</span>
            <span>
              Kiểm tra gần nhất: <strong className="text-slate-700">{checkedAt}</strong>
            </span>
          </div>

          {status === 'FAILED' && sync?.errorCode && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2 mt-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>Lỗi đồng bộ: {sync.errorCode}. Vui lòng kiểm tra cấu hình bot và thử lại.</span>
            </div>
          )}
        </div>

        {/* Right Action */}
        <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing || !isOwner}
            title={!isOwner ? 'Chỉ tài khoản Chủ sở hữu (OWNER) mới có quyền đồng bộ' : undefined}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white font-semibold text-xs transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-95"
          >
            {isSyncing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang đồng bộ...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Đồng bộ menu Telegram</span>
              </>
            )}
          </button>

          {isUpToDate && (
            <span className="text-[11px] text-emerald-600 font-medium">
              Menu Telegram đang khớp phiên bản mới nhất
            </span>
          )}
        </div>
      </div>

      {/* Note distinguishing Save vs Sync */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
        <span className="font-bold text-slate-700 shrink-0">Lưu ý:</span>
        <span>
          Nút <strong>Lưu nội dung</strong> (bên dưới) dùng để lưu câu chữ và mô tả vào cơ sở dữ liệu hệ thống (bot tự động đọc sau tối đa 15 giây). Còn nút <strong>Đồng bộ menu Telegram</strong> trên đây chỉ cần bấm khi bạn muốn cập nhật danh sách menu gợi ý khi gõ phím trên ứng dụng Telegram.
        </span>
      </div>
    </div>
  );
}

