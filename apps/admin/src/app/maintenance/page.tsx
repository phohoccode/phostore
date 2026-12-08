import React from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Mail, Phone, ShieldCheck, Wrench } from 'lucide-react';
import type { PublicWebsiteMaintenanceDto } from '@sumistore/contracts';
import { getPublicWebsiteMaintenance } from '@/lib/server/site-maintenance';
import { getSiteLegalConfig } from '@/config/site-legal';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import { MaintenanceCountdown } from '@/components/storefront/maintenance-countdown';
import { StatusBadge } from '@/components/Badge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Website đang bảo trì nâng cấp | PhoStore',
  description: 'PhoStore đang bảo trì nâng cấp hệ thống. Quý khách vui lòng quay lại sau ít phút.',
  robots: {
    index: false,
    follow: false,
  },
};

function formatVietnamDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function parseMaintenanceHeader(raw: string | null): PublicWebsiteMaintenanceDto | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<PublicWebsiteMaintenanceDto>;
    if (typeof parsed?.title !== 'string' || typeof parsed?.message !== 'string') return null;
    return {
      enabled: Boolean(parsed.enabled),
      title: parsed.title,
      message: parsed.message,
      expectedEndAt: typeof parsed.expectedEndAt === 'string' ? parsed.expectedEndAt : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return null;
  }
}

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams?: Promise<{ preview?: string }>;
}) {
  const [resolvedParams, headerStore] = await Promise.all([
    searchParams ?? Promise.resolve(undefined),
    headers(),
  ]);
  const isPreview = resolvedParams?.preview === '1';
  const fromMiddleware = parseMaintenanceHeader(headerStore.get('x-site-maintenance-payload'));
  const maintenance = fromMiddleware ?? (await getPublicWebsiteMaintenance({ bypassCache: true }));
  const legal = getSiteLegalConfig();
  const formattedTargetTime = formatVietnamDateTime(maintenance.expectedEndAt);

  return (
    <div className="relative z-10 min-h-screen bg-surface-bg text-slate-900 flex flex-col font-sans">
      {isPreview && (
        <div className="bg-amber-500 text-amber-950 border-b border-amber-600/30">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span>
              Chế độ xem trước của Admin — Đây là màn hình khách hàng sẽ nhìn thấy khi Website bật
              bảo trì (HTTP 503).
            </span>
            <Link
              href="/admin/settings"
              className="inline-flex items-center gap-1.5 bg-amber-950 text-white px-3 py-1 hover:bg-amber-900 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại Cài đặt</span>
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-16">
        <div className="w-full max-w-2xl rounded-none border border-slate-200/90 bg-white divide-y divide-slate-100">
          {/* Header */}
          <div className="p-6 sm:p-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Image
                  src="/icons/icon-192x192.png"
                  alt={`${legal.brandName} Logo`}
                  width={36}
                  height={36}
                  className="h-9 w-9 rounded-none object-contain"
                />
                <div>
                  <span className="text-base font-bold tracking-tight text-slate-900 block leading-tight">
                    {legal.brandName}
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium block">
                    {legal.tagline}
                  </span>
                </div>
              </div>
              <StatusBadge tone="warning">
                <span className="inline-flex items-center gap-1">
                  <Wrench className="w-3 h-3" />
                  <span>Bảo trì hệ thống</span>
                </span>
              </StatusBadge>
            </div>

            <div className="space-y-2.5 pt-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
                {maintenance.title}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {maintenance.message}
              </p>
            </div>

            <div className="pt-1">
              <MaintenanceCountdown
                expectedEndAt={maintenance.expectedEndAt}
                formattedTargetTime={formattedTargetTime}
              />
            </div>
          </div>

          {/* Assurance & Support Channels */}
          <div className="p-6 sm:p-8 bg-slate-50/50 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Đơn hàng đã thanh toán thành công và Số dư ví nội bộ của Quý khách luôn được bảo
                toàn nguyên vẹn. Nếu cần hỗ trợ khẩn cấp trong thời gian bảo trì, vui lòng liên hệ
                trực tiếp qua các kênh chính thức dưới đây:
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <SupportContactLinks
                telegramUrl={legal.telegramSupportUrl}
                facebookUrl={legal.facebookUrl}
                zaloUrl={legal.zaloUrl}
                showLabels={true}
                size="sm"
              />

              {(legal.businessInfo.contactPhone || legal.businessInfo.contactEmail) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                  {legal.businessInfo.contactPhone && (
                    <a
                      href={`tel:${legal.businessInfo.contactPhone}`}
                      className="inline-flex items-center gap-1.5 font-medium hover:text-brand-700 hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{legal.businessInfo.contactPhone}</span>
                    </a>
                  )}
                  {legal.businessInfo.contactEmail && (
                    <a
                      href={`mailto:${legal.businessInfo.contactEmail}`}
                      className="inline-flex items-center gap-1.5 font-medium hover:text-brand-700 hover:underline"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span>{legal.businessInfo.contactEmail}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer Legal Links (always exempt & accessible) */}
          <div className="px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} {legal.brandName}</span>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/policies" className="hover:text-brand-700 hover:underline font-medium">
                Trung tâm chính sách
              </Link>
              <span>•</span>
              <Link
                href="/support/complaints"
                className="hover:text-brand-700 hover:underline font-medium"
              >
                Tiếp nhận &amp; giải quyết khiếu nại
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
