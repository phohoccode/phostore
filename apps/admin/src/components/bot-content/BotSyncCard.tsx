'use client';

import React from 'react';
import { Send, CheckCircle2, AlertCircle, HelpCircle, Loader2 } from 'lucide-react';
import { BotCommandsDto } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { StatusBadge } from '../Badge';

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
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4 dark:bg-slate-900 dark:border-slate-800">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left info */}
        <div className="space-y-1.5 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Đồng bộ Menu lệnh Telegram</h3>

            {/* Sync Status Badge */}
            {status === 'SYNCED' ? (
              <StatusBadge
                tone="success"
                icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
              >
                Đã đồng bộ
              </StatusBadge>
            ) : status === 'FAILED' ? (
              <StatusBadge
                tone="danger"
                icon={<AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
              >
                Đồng bộ thất bại
              </StatusBadge>
            ) : (
              <StatusBadge
                tone="neutral"
                icon={<HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
              >
                Chưa đồng bộ
              </StatusBadge>
            )}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
            Cập nhật menu gợi ý khi khách gõ / trên Telegram.
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-400 dark:text-slate-500">
            <span>
              Phiên bản nội dung: <strong className="text-slate-700 dark:text-slate-300">v{currentRevision}</strong>
            </span>
            <span>•</span>
            <span>
              Phiên bản đã đồng bộ Telegram:{' '}
              <strong className="text-slate-700 dark:text-slate-300">
                {syncedRevision !== null ? `v${syncedRevision}` : 'Chưa'}
              </strong>
            </span>
            <span>•</span>
            <span>
              Kiểm tra gần nhất: <strong className="text-slate-700 dark:text-slate-300">{checkedAt}</strong>
            </span>
          </div>

          {status === 'FAILED' && sync?.errorCode && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2 mt-2 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <div>
                <span>Chưa đồng bộ được. Kiểm tra kết nối Bot rồi thử lại.</span>
                <details>
                  <summary className="cursor-pointer">Chi tiết kỹ thuật</summary>
                  <code>
                    {/^[A-Z0-9_]{1,80}$/.test(sync.errorCode)
                      ? sync.errorCode
                      : 'TELEGRAM_SYNC_FAILED'}
                  </code>
                </details>
              </div>
            </div>
          )}
        </div>

        {/* Right Action */}
        <div className="shrink-0 flex flex-col items-center sm:items-end justify-between sm:justify-center gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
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
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              Menu Telegram đang khớp phiên bản mới nhất
            </span>
          )}
        </div>
      </div>

      {/* Note distinguishing Save vs Sync */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-500 leading-relaxed flex items-start gap-2 dark:bg-slate-800/60 dark:border-slate-800 dark:text-slate-400">
        <span className="font-bold text-slate-700 dark:text-slate-300 shrink-0">Lưu ý:</span>
        <span>
          <strong>Lưu nội dung</strong> áp dụng cho tin nhắn Bot trong tối đa 15 giây. Đổi mô tả
          lệnh cần lưu rồi <strong>Đồng bộ menu Telegram</strong>.
        </span>
      </div>
    </div>
  );
}
