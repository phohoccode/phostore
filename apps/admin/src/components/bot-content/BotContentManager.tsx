'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Terminal,
  MessageSquare,
  Save,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { BotContentDto, BotCommandsDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminApiError, AdminConflictError } from '@/lib/admin-errors';

import { BotSyncCard } from './BotSyncCard';
import { BotCommandsSection } from './BotCommandsSection';
import { BotMessagesSection } from './BotMessagesSection';
import { BotContentLoadingSkeleton } from './BotContentLoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';

const BotPreviewModal = dynamic(
  () => import('./BotPreviewModal').then((m) => m.BotPreviewModal),
  { ssr: false },
);

const BotResetDialog = dynamic(
  () => import('./BotResetDialog').then((m) => m.BotResetDialog),
  { ssr: false },
);

export function BotContentManager() {
  const { user, handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();
  const isOwner = user?.role === 'OWNER';

  const [botContent, setBotContent] = useState<BotContentDto | null>(null);
  const [botCommands, setBotCommands] = useState<BotCommandsDto | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRevisionConflict, setHasRevisionConflict] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'commands' | 'messages'>('commands');

  // Preview Modal state
  const [previewField, setPreviewField] = useState<{
    key: string;
    description: string;
    value: string;
  } | null>(null);

  // Reset Dialog state
  const [resetTarget, setResetTarget] = useState<{
    key?: string;
    description?: string;
    defaultValue?: string;
    isAll?: boolean;
  } | null>(null);

  const saveLock = useRef(false);

  // Fetch bot content and commands
  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      setHasRevisionConflict(false);

      try {
        const [contentData, commandsData] = await Promise.all([
          dataProvider.getBotContent({ signal }),
          dataProvider.getBotCommands({ signal }),
        ]);

        if (signal?.aborted) return;

        setBotContent(contentData);
        setBotCommands(commandsData);

        // Populate local edit map
        const initialMap: Record<string, string> = {};
        for (const f of contentData.fields || []) {
          initialMap[f.key] = f.value;
        }
        setValues(initialMap);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        setError(friendlyError(err));
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadData]);

  // Track modified keys
  const modifiedKeys = useMemo(() => {
    if (!botContent?.fields) return [];
    return botContent.fields
      .filter((f) => values[f.key] !== undefined && values[f.key] !== f.value)
      .map((f) => f.key);
  }, [botContent, values]);

  const hasUnsavedChanges = modifiedKeys.length > 0;

  // Warn before leaving page with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  // Field change handler
  const handleFieldChange = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  // Revert local changes
  const handleRevertAll = () => {
    if (!botContent) return;
    const restoredMap: Record<string, string> = {};
    for (const f of botContent.fields) {
      restoredMap[f.key] = f.value;
    }
    setValues(restoredMap);
  };

  // Save content changes to backend
  const handleSave = async () => {
    if (!botContent || !hasUnsavedChanges || isSaving || !isOwner) return;
    if (saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setHasRevisionConflict(false);

    try {
      const patchValues: Record<string, string> = {};
      for (const key of modifiedKeys) {
        patchValues[key] = values[key];
      }

      const updated = await dataProvider.updateBotContent({
        revision: botContent.revision,
        values: patchValues,
      });

      setBotContent(updated);
      const updatedMap: Record<string, string> = {};
      for (const f of updated.fields) {
        updatedMap[f.key] = f.value;
      }
      setValues(updatedMap);

      // Also refresh commands sync state
      dataProvider
        .getBotCommands()
        .then(setBotCommands)
        .catch(() => {});

      notifications.success('botContentSave');
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      if (
        err instanceof AdminConflictError ||
        (err instanceof AdminApiError && err.statusCode === 409)
      ) {
        setHasRevisionConflict(true);
      }
      notifications.error(err, 'botContentSave');
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  // Sync commands with Telegram setMyCommands
  const handleSyncCommands = async () => {
    if (!botContent || isSyncing || !isOwner) return;
    setIsSyncing(true);

    try {
      const result = await dataProvider.syncBotCommands({ revision: botContent.revision });
      setBotCommands(result);
      if (result.sync.status === 'SYNCED') {
        notifications.success('botCommandsSync');
      } else {
        notifications.error(
          new Error(result.sync.errorCode || 'TELEGRAM_SYNC_FAILED'),
          'botCommandsSync',
        );
      }
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      notifications.error(err, 'botCommandsSync');
    } finally {
      setIsSyncing(false);
    }
  };

  // Reset single key or all keys
  const handleConfirmReset = async () => {
    if (!botContent || !resetTarget || isResetting || !isOwner) return;
    setIsResetting(true);

    try {
      const keysToReset = resetTarget.isAll
        ? botContent.fields.map((f) => f.key)
        : resetTarget.key
          ? [resetTarget.key]
          : [];

      if (keysToReset.length === 0) {
        setIsResetting(false);
        setResetTarget(null);
        return;
      }

      const updated = await dataProvider.resetBotContent({
        revision: botContent.revision,
        keys: keysToReset,
        confirm: true,
      });

      setBotContent(updated);
      const updatedMap: Record<string, string> = {};
      for (const f of updated.fields) {
        updatedMap[f.key] = f.value;
      }
      setValues(updatedMap);

      dataProvider
        .getBotCommands()
        .then(setBotCommands)
        .catch(() => {});

      notifications.success('botContentReset');
      setResetTarget(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      notifications.error(err, 'botContentReset');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Non-Owner Notice */}
      {!isOwner && (
        <div className="p-4 rounded-none bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-3 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">Chế độ xem cấu hình (Chỉ đọc):</p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
              Chỉ chủ sở hữu được lưu, khôi phục và đồng bộ nội dung.
            </p>
          </div>
        </div>
      )}

      {/* Revision Conflict Alert */}
      {hasRevisionConflict && (
        <div className="p-4 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start justify-between gap-3 animate-fade-in dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">Xung đột phiên bản nội dung:</p>
              <p className="text-[11px] text-rose-800 dark:text-rose-300 leading-relaxed">
                Nội dung đã thay đổi ở phiên khác. Tải lại trước khi lưu để tránh ghi đè.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadData()}
            className="control inline-flex items-center gap-1.5 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tải lại dữ liệu</span>
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && <BotContentLoadingSkeleton />}

      {/* Error State */}
      {!isLoading && error && (
        <ErrorState
          title="Không thể tải nội dung Bot Telegram"
          description={error}
          onRetry={() => loadData()}
        />
      )}

      {/* Main Content */}
      {!isLoading && !error && botContent && (
        <div className={`space-y-6 ${hasUnsavedChanges ? 'pb-24' : ''}`}>
          {/* Top Sync Card */}
          <BotSyncCard
            commandsDto={botCommands}
            currentRevision={botContent.revision}
            isSyncing={isSyncing}
            onSync={handleSyncCommands}
            isOwner={isOwner}
          />

          {/* Sub Navigation Tabs */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-1">
            <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-none min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setActiveSubTab('commands')}
                className={`control-tab inline-flex items-center gap-2 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors -mb-1 whitespace-nowrap shrink-0 ${
                  activeSubTab === 'commands'
                    ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Terminal className="w-4 h-4 shrink-0" />
                <span>Lệnh Bot (9 lệnh)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('messages')}
                className={`control-tab inline-flex items-center gap-2 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors -mb-1 whitespace-nowrap shrink-0 ${
                  activeSubTab === 'messages'
                    ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Tin nhắn & Câu chữ (21 mục)</span>
              </button>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => loadData()}
                disabled={isLoading}
                title="Làm mới dữ liệu từ máy chủ"
                className="control-icon-compact border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 justify-center"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Active Tab View */}
          {activeSubTab === 'commands' ? (
            <BotCommandsSection
              fields={botContent.fields}
              values={values}
              onChange={handleFieldChange}
              onPreview={(key, description, value) => setPreviewField({ key, description, value })}
              onResetKey={(key, description, defaultValue) =>
                setResetTarget({ key, description, defaultValue })
              }
              isOwner={isOwner}
            />
          ) : (
            <BotMessagesSection
              fields={botContent.fields}
              values={values}
              onChange={handleFieldChange}
              onPreview={(key, description, value) => setPreviewField({ key, description, value })}
              onResetKey={(key, description, defaultValue) =>
                setResetTarget({ key, description, defaultValue })
              }
              isOwner={isOwner}
            />
          )}

          {/* Sticky Unsaved Changes Save Bar */}
          {hasUnsavedChanges && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-full max-w-2xl px-3 sm:px-4 animate-slide-up">
              <div className="p-3 sm:p-4 rounded-none bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-none bg-amber-400 animate-pulse shrink-0" />
                  <span className="text-xs sm:text-sm font-medium">
                    Có <strong>{modifiedKeys.length}</strong> thay đổi chưa lưu
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={handleRevertAll}
                    disabled={isSaving}
                    className="control px-3 border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition-colors justify-center"
                  >
                    Hủy tất cả
                  </button>

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving || !isOwner}
                    className="control inline-flex items-center gap-1.5 px-4 bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white text-xs font-bold transition-all disabled:opacity-50"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Đang lưu...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Lưu nội dung</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Preview Modal */}
          {previewField && (
            <BotPreviewModal
              isOpen={Boolean(previewField)}
              onClose={() => setPreviewField(null)}
              fieldKey={previewField.key}
              fieldDescription={previewField.description}
              fieldValue={previewField.value}
            />
          )}

          {/* Reset Dialog */}
          {resetTarget && (
            <BotResetDialog
              isOpen={Boolean(resetTarget)}
              onClose={() => setResetTarget(null)}
              onConfirm={handleConfirmReset}
              fieldKey={resetTarget.key}
              fieldDescription={resetTarget.description}
              defaultValue={resetTarget.defaultValue}
              isAll={resetTarget.isAll}
              isResetting={isResetting}
            />
          )}
        </div>
      )}
    </div>
  );
}
