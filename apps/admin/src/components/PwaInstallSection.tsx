'use client';

import React, { useState } from 'react';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  CheckCircle2,
  RefreshCw,
  MonitorSmartphone,
  Info,
  MoreVertical,
  ChevronRight,
} from 'lucide-react';
import { usePwa } from '@/lib/pwa-context';

export function PwaInstallSection() {
  const {
    installMode,
    isStandalone,
    isInstalling,
    updateAvailable,
    promptInstall,
    applyUpdate,
  } = usePwa();

  const [promptFeedback, setPromptFeedback] = useState<string | null>(null);

  // Hide installation controls and guides once running inside installed standalone mode
  // unless a newer Service Worker version is ready to activate.
  if (isStandalone && !updateAvailable) {
    return null;
  }

  const handleInstallClick = async () => {
    setPromptFeedback(null);
    const outcome = await promptInstall();
    if (outcome === 'dismissed') {
      setPromptFeedback('Bạn đã đóng hộp thoại cài đặt. Bạn vẫn có thể cài từ menu trình duyệt bất cứ lúc nào.');
    }
  };

  return (
    <section
      id="pwa-install"
      aria-labelledby="pwa-install-heading"
      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden divide-y divide-slate-100 dark:divide-slate-800"
    >
      {updateAvailable && (
        <div className="p-4 sm:p-5 bg-brand-50/60 dark:bg-brand-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-brand-900 dark:text-brand-200">
              Có phiên bản mới của SumiStore Admin
            </h3>
            <p className="text-xs text-brand-700 dark:text-brand-300">
              Tải lại để áp dụng bản cập nhật giao diện và tài nguyên tĩnh mới nhất.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cập nhật ngay</span>
          </button>
        </div>
      )}

      {!isStandalone && (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200/70 dark:border-brand-800/70 text-brand-700 dark:text-brand-300 flex items-center justify-center shrink-0">
                <MonitorSmartphone className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <h2 id="pwa-install-heading" className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Cài đặt Ứng dụng Web (PWA)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Mở SumiStore Admin trực tiếp từ màn hình chính trên điện thoại hoặc máy tính như ứng dụng độc lập.
                </p>
              </div>
            </div>

            {installMode === 'prompt-ready' && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                disabled={isInstalling}
                className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isInstalling ? 'Đang mở...' : 'Cài ứng dụng'}</span>
              </button>
            )}

            {installMode === 'installed' && (
              <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Đã cài đặt</span>
              </span>
            )}
          </div>

          {installMode === 'ios-safari-guide' && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <Smartphone className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" aria-hidden="true" />
                <span>Hướng dẫn cài trên iPhone / iPad (Safari)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-400 leading-relaxed">
                <li>
                  Nhấn biểu tượng{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                    <Share className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Chia sẻ
                  </span>{' '}
                  trên thanh công cụ Safari.
                </li>
                <li>
                  Cuộn xuống và chọn{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                    <PlusSquare className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Thêm vào Màn hình chính
                  </span>
                  .
                </li>
                <li>
                  Nhấn <strong className="text-slate-800 dark:text-slate-200">Thêm</strong> ở góc trên bên phải để hoàn tất.
                </li>
              </ol>
            </div>
          )}

          {installMode === 'ios-other-browser-guide' && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <Smartphone className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" aria-hidden="true" />
                <span>Cài đặt trên iPhone / iPad</span>
              </div>
              <p>
                Mở trang này bằng <strong className="text-slate-800 dark:text-slate-200">Safari</strong>, sau đó chọn{' '}
                <strong className="text-slate-800 dark:text-slate-200 inline-flex items-center gap-1">
                  Chia sẻ <ChevronRight className="w-3 h-3 text-slate-400 inline shrink-0" /> Thêm vào Màn hình chính
                </strong>.
              </p>
            </div>
          )}

          {installMode === 'android-browser-guide' && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Trên Android Chrome/Edge: mở menu trình duyệt (
                <MoreVertical className="w-3.5 h-3.5 inline text-slate-800 dark:text-slate-200 align-middle shrink-0" aria-label="Menu" />
                ) và chọn{' '}
                <strong className="text-slate-800 dark:text-slate-200">Cài đặt ứng dụng</strong> hoặc{' '}
                <strong className="text-slate-800 dark:text-slate-200">Thêm vào màn hình chính</strong> (nếu đã cài sẵn, hãy mở trực tiếp từ biểu tượng ứng dụng).
              </p>
            </div>
          )}

          {installMode === 'desktop-browser-guide' && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Trên Chrome/Edge máy tính: nhấn biểu tượng <strong className="text-slate-800 dark:text-slate-200">Cài đặt</strong> trên thanh địa chỉ hoặc mở menu trình duyệt{' '}
                <ChevronRight className="w-3 h-3 text-slate-400 inline shrink-0" />{' '}
                <strong className="text-slate-800 dark:text-slate-200">Cài đặt SumiStore Admin</strong> (nếu đã cài sẵn, bạn có thể mở trực tiếp từ ứng dụng trên máy).
              </p>
            </div>
          )}

          {installMode === 'unsupported' && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Trình duyệt hiện tại không hỗ trợ cài đặt Web App. Vui lòng sử dụng Chrome, Edge (Android/Windows/macOS) hoặc Safari (iPhone/iPad).
              </p>
            </div>
          )}

          {promptFeedback && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{promptFeedback}</p>
          )}
        </div>
      )}
    </section>
  );
}

