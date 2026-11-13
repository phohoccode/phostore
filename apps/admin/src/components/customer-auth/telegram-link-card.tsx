'use client';

import React, { useEffect, useState } from 'react';
import {
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Clock,
  RotateCw,
  ShieldAlert,
  Info,
  Copy,
} from 'lucide-react';
import {
  fetchCustomerSession,
  createTelegramBotLink,
  buildTelegramAuthStartUrl,
  getTelegramAuthStart,
  CustomerSessionData,
  CustomerAuthError,
} from '@/lib/customer-auth-client';

export function TelegramLinkCard() {
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);

  // Bot Link Challenge State
  const [isInitiating, setIsInitiating] = useState(false);
  const [botPayload, setBotPayload] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [isCommandCopied, setIsCommandCopied] = useState(false);
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number | null>(null);
  const [botLinkError, setBotLinkError] = useState<string | null>(null);

  // OIDC State
  const [isCheckingOidc, setIsCheckingOidc] = useState(false);
  const [oidcStatus, setOidcStatus] = useState<'idle' | 'unavailable' | 'available'>('idle');
  const [oidcUrl, setOidcUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchCustomerSession()
      .then((data) => {
        if (active) {
          setSession(data);
          if (data.linkedProviders?.some((provider) => provider.toUpperCase() === 'TELEGRAM_OIDC')) {
            setOidcStatus('available');
            setOidcUrl(buildTelegramAuthStartUrl({ mode: 'link', next: '/account/telegram' }));
          }
          setIsLoadingSession(false);
        }
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false });
          setIsLoadingSession(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Telegram may open an existing chat without forwarding the deep-link
  // payload. While a challenge is active, refresh the authoritative session
  // so the card changes to a confirmed state as soon as the bot consumes it.
  useEffect(() => {
    if (!botPayload) return;
    let active = true;
    const interval = setInterval(() => {
      void fetchCustomerSession().then((fresh) => {
        if (!active || !fresh.authenticated) return;
        setSession(fresh);
        if (fresh.linkedProviders?.some((provider) => provider.toUpperCase() === 'TELEGRAM_OIDC')) {
          setOidcStatus('available');
          setOidcUrl(buildTelegramAuthStartUrl({ mode: 'link', next: '/account/telegram' }));
        }
        if (fresh.linkedProviders?.some((provider) => provider.toUpperCase() === 'TELEGRAM_BOT')) {
          setBotPayload(null);
          setBotUsername(null);
          setExpiresAt(null);
        }
      });
    }, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [botPayload]);

  // Expiration Countdown
  useEffect(() => {
    if (!expiresAt) {
      setTimeLeftSeconds(null);
      return;
    }

    const updateTimer = () => {
      const remaining = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
      setTimeLeftSeconds(remaining);
      if (remaining <= 0) {
        setBotPayload(null);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  const handleStartBotLink = async () => {
    setIsInitiating(true);
    setBotLinkError(null);

    try {
      const res = await createTelegramBotLink(session?.csrfToken);
      setBotPayload(res.botStartPayload);
      setBotUsername(res.botUsername);
      setExpiresAt(new Date(res.expiresAt));
      setIsInitiating(false);
    } catch (err) {
      setIsInitiating(false);
      if (err instanceof CustomerAuthError) {
        if (err.code === 'ACCOUNT_MERGE_REVIEW_REQUIRED' || err.status === 409) {
          setBotLinkError(
            'Tài khoản Telegram này đã được liên kết với một tài khoản khác. Vui lòng liên hệ hỗ trợ nếu cần trợ giúp.',
          );
        } else {
          setBotLinkError(err.message);
        }
      } else {
        setBotLinkError('Không thể tạo mã liên kết Telegram. Vui lòng thử lại sau.');
      }
    }
  };

  const handleCheckOidc = async () => {
    setIsCheckingOidc(true);
    try {
      const res = await getTelegramAuthStart({ mode: 'link', next: '/account/telegram', probe: true });
      if (res.available) {
        setOidcStatus('available');
        setOidcUrl(buildTelegramAuthStartUrl({ mode: 'link', next: '/account/telegram' }));
      } else {
        setOidcStatus('unavailable');
      }
    } catch {
      setOidcStatus('unavailable');
    } finally {
      setIsCheckingOidc(false);
    }
  };

  if (isLoadingSession) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
        <p className="mt-2 text-xs text-slate-500">Đang tải trạng thái Telegram...</p>
      </div>
    );
  }

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const botDeepLink = botPayload && botUsername ? `https://t.me/${botUsername}?start=${encodeURIComponent(botPayload)}` : null;
  const botCommand = botPayload ? `/start ${botPayload}` : null;
  const telegramBotLinked = Boolean(
    session?.linkedProviders?.some((provider) => provider.toUpperCase() === 'TELEGRAM_BOT'),
  );
  const telegramOidcLinked = Boolean(
    session?.linkedProviders?.some((provider) => provider.toUpperCase() === 'TELEGRAM_OIDC'),
  );

  const copyBotCommand = async () => {
    if (!botCommand || !navigator.clipboard) return;
    await navigator.clipboard.writeText(botCommand);
    setIsCommandCopied(true);
    window.setTimeout(() => setIsCommandCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Bot Link Challenge Card (Primary verified method) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#2AABEE] border border-[#2AABEE]/20">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {telegramOidcLinked && !telegramBotLinked
                ? 'Đã đăng nhập Telegram — liên kết Bot để đồng bộ'
                : 'Liên kết tài khoản với Telegram Bot'}
            </h2>
            <p className="text-xs text-slate-500">
              {telegramOidcLinked && !telegramBotLinked
                ? 'Telegram Web đã xác minh danh tính. Liên kết thêm Bot để đồng bộ lịch sử đơn hàng và nhận thông báo.'
                : 'Kết nối định danh an toàn để đồng bộ lịch sử đơn hàng và nhận thông báo từ PhoStore Bot.'}
            </p>
          </div>
        </div>

        {botLinkError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <p className="leading-relaxed">{botLinkError}</p>
          </div>
        )}

        {telegramOidcLinked && !telegramBotLinked && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <p className="leading-relaxed">
              Bạn đã đăng nhập bằng Telegram Web (OIDC). Để đồng bộ đơn hàng và nhận thông báo từ Bot,
              cần xác nhận liên kết Bot Telegram thêm một lần.
            </p>
          </div>
        )}

        {telegramBotLinked ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Telegram đã được liên kết</p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-700">
                Tài khoản Telegram này đã được xác minh và gắn với tài khoản PhoStore hiện tại.
              </p>
            </div>
          </div>
        ) : botPayload && timeLeftSeconds && timeLeftSeconds > 0 ? (
          <div className="space-y-4 rounded-xl border border-[#2AABEE]/30 bg-sky-50/50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Mã liên kết một lần đã sẵn sàng</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-sky-700 border border-sky-200 shadow-xs">
                <Clock className="h-3.5 w-3.5 text-sky-600" />
                Hết hạn sau: {formatCountdown(timeLeftSeconds)}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Nhấn nút bên dưới để mở Telegram Bot. Khi bạn nhấn <strong>Bắt đầu (Start)</strong> trong cuộc trò chuyện, Bot sẽ tự động xác minh và gắn kết tài khoản Telegram của bạn với tài khoản PhoStore này.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <a
                href={botDeepLink || '#'}
                onClick={(event) => { if (!botDeepLink) event.preventDefault(); }}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#229ED9] active:scale-[0.99]"
              >
                <Send className="h-4 w-4 fill-white" />
                <span>Mở Telegram Bot để xác nhận</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </a>

              <button
                type="button"
                onClick={handleStartBotLink}
                disabled={isInitiating}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5 text-slate-400" />
                <span>Tạo mã mới</span>
              </button>
            </div>

            {botCommand && (
              <div className="rounded-lg border border-sky-100 bg-white p-3">
                <p className="text-[11px] text-slate-500">
                  Nếu Telegram chỉ gửi <code>/start</code>, hãy gửi lệnh đầy đủ này trong cuộc trò chuyện với bot:
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-slate-100 px-2.5 py-2 text-[11px] text-slate-700">
                    {botCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyBotCommand()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    aria-label="Sao chép lệnh liên kết Telegram"
                  >
                    {isCommandCopied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {isCommandCopied ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-sky-100 pt-3 text-[11px] text-slate-500 space-y-1">
              <p className="font-medium text-slate-700">Ghi chú bảo mật:</p>
              <ul className="list-disc list-inside space-y-0.5 text-slate-500">
                <li>Mã liên kết chỉ có hiệu lực một lần và tự động hủy sau 10 phút.</li>
                <li>Không chia sẻ liên kết này cho bất kỳ ai khác để bảo vệ tài khoản.</li>
              </ul>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Nhấn nút bên dưới để tạo yêu cầu liên kết. Hệ thống sẽ cấp một phiên xác thực một lần để bạn mở Telegram và xác nhận quyền sở hữu tài khoản.
            </p>

            <button
              type="button"
              onClick={handleStartBotLink}
              disabled={isInitiating}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#229ED9] focus-visible:outline-2 focus-visible:outline-[#2AABEE] disabled:opacity-60"
            >
              {isInitiating ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <Send className="h-4 w-4 fill-white" />
              )}
              <span>Bắt đầu liên kết Telegram</span>
            </button>
          </div>
        )}
      </div>

      {/* Telegram OIDC Status Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Info className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Liên kết trực tiếp qua Telegram Web (OIDC)</h2>
            <p className="text-xs text-slate-500">
              Phương thức đăng nhập trực tiếp qua trình duyệt bằng giao thức OIDC.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-xs text-slate-600 space-y-3">
          <p className="leading-relaxed">
            Telegram Web (OIDC) và Telegram Bot là hai định danh được xác minh riêng. OIDC dùng cho đăng nhập trình duyệt;
            Bot dùng để đồng bộ đơn hàng và nhận thông báo.
          </p>

          {telegramOidcLinked && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>Đã đăng nhập bằng Telegram Web (OIDC).</p>
            </div>
          )}

          {oidcStatus === 'unavailable' && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <p>Đăng nhập Telegram OIDC hiện chưa khả dụng. Vui lòng sử dụng phương thức liên kết qua Bot Telegram ở trên.</p>
            </div>
          )}

          {oidcStatus === 'available' && oidcUrl && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <p>Cổng OIDC đã sẵn sàng. Bạn có thể nhấn để hoàn tất liên kết.</p>
              <a
                href={oidcUrl}
                className="ml-auto inline-flex items-center gap-1 rounded bg-brand-500 px-2 py-1 text-white text-[11px] font-semibold"
              >
                <span>Mở OIDC</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {oidcStatus === 'idle' && (
            <button
              type="button"
              onClick={handleCheckOidc}
              disabled={isCheckingOidc}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isCheckingOidc ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}
              <span>Kiểm tra trạng thái OIDC</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

