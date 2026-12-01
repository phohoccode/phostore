import React from 'react';
import { Mail, Phone, MapPin, Building2, Send, Clock } from 'lucide-react';
import { getSiteLegalConfig } from '@/config/site-legal';

export interface LegalEntityCardProps {
  title?: string;
  description?: string;
}

/**
 * Displays verified website owner/operator identity and official contact channels
 * from runtime legal configuration without fabricating placeholder records.
 */
export function LegalEntityCard({
  title = 'Thông tin đơn vị chủ quản & kênh tiếp nhận chính thức',
  description = 'Chủ thể vận hành website thương mại điện tử PhoStore và đầu mối tiếp nhận phản ánh, khiếu nại, yêu cầu về dữ liệu cá nhân:',
}: LegalEntityCardProps) {
  const legal = getSiteLegalConfig();
  const { businessInfo } = legal;

  return (
    <div className="rounded-none border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3 text-xs text-slate-700">
      <div className="space-y-1">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">{title}</h3>
        <p className="text-slate-600 leading-relaxed">{description}</p>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="flex items-start gap-2">
          <Building2 className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Chủ sở hữu / Đơn vị chủ quản</dt>
            <dd className="font-semibold text-slate-900">
              {businessInfo.ownerName ?? 'Đang cập nhật theo hồ sơ đăng ký (NEXT_PUBLIC_SITE_OWNER_NAME)'}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <span className="text-[11px] font-mono font-bold text-slate-400 mt-0.5 shrink-0">MST</span>
          <div>
            <dt className="text-[11px] text-slate-500">Mã số thuế / Số ĐKKD</dt>
            <dd className="font-semibold text-slate-900">
              {businessInfo.taxId ?? 'Đang cập nhật theo hồ sơ thuế (NEXT_PUBLIC_SITE_TAX_ID)'}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2 sm:col-span-2">
          <MapPin className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Địa chỉ liên hệ / Tiếp nhận hồ sơ</dt>
            <dd className="font-medium text-slate-800">
              {businessInfo.contactAddress ??
                'Đang cập nhật địa chỉ liên hệ chính thức (NEXT_PUBLIC_SITE_CONTACT_ADDRESS)'}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Mail className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Email tiếp nhận chính thức</dt>
            <dd className="font-semibold text-slate-900">
              {businessInfo.contactEmail ? (
                <a
                  href={`mailto:${businessInfo.contactEmail}`}
                  className="text-brand-700 hover:underline"
                >
                  {businessInfo.contactEmail}
                </a>
              ) : (
                'Đang cập nhật Email (NEXT_PUBLIC_SITE_CONTACT_EMAIL)'
              )}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Phone className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Hotline / Số điện thoại hỗ trợ</dt>
            <dd className="font-semibold text-slate-900">
              {businessInfo.contactPhone ? (
                <a
                  href={`tel:${businessInfo.contactPhone}`}
                  className="text-brand-700 hover:underline"
                >
                  {businessInfo.contactPhone}
                </a>
              ) : (
                'Đang cập nhật Hotline (NEXT_PUBLIC_SITE_CONTACT_PHONE)'
              )}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Send className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Hỗ trợ trực tuyến nhanh</dt>
            <dd className="font-semibold text-slate-900">
              <a
                href={legal.telegramSupportUrl}
                target="_blank"
                rel="noreferrer"
                className="text-brand-700 hover:underline"
              >
                Telegram {legal.telegramSupportUsername}
              </a>
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Clock className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div>
            <dt className="text-[11px] text-slate-500">Thời gian vận hành & hỗ trợ</dt>
            <dd className="font-medium text-slate-700">{businessInfo.operatingHours}</dd>
          </div>
        </div>
      </dl>
    </div>
  );
}
