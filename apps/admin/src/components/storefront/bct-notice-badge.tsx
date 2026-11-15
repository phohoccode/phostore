'use client';

import React from 'react';
import { getSiteLegalConfig, isBctVerified, type BctVerificationConfig } from '@/config/site-legal';
import { ShieldCheck } from 'lucide-react';

interface BctNoticeBadgeProps {
  config?: BctVerificationConfig;
  className?: string;
}

/**
 * Component hiển thị huy hiệu thông báo/đăng ký website TMĐT với Bộ Công Thương.
 *
 * QUY TẮC PHÁP LÝ BẮT BUỘC:
 * 1. Tuyệt đối không hiển thị logo hoặc thông điệp 'Đã thông báo Bộ Công Thương' khi chưa có xác nhận chính thức.
 * 2. Component chỉ render khi isBctVerified() trả về true (isRegistered === true VÀ URL thuộc tên miền online.gov.vn).
 * 3. Nếu chưa xác minh, component trả về null (không tạo placeholder, không giả lập huy hiệu).
 */
export function BctNoticeBadge({ config, className = '' }: BctNoticeBadgeProps) {
  const bctConfig = config || getSiteLegalConfig().bctVerification;

  if (!isBctVerified(bctConfig) || !bctConfig.verificationUrl) {
    return null;
  }

  return (
    <div className={`inline-block ${className}`}>
      <a
        href={bctConfig.verificationUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Website thương mại điện tử đã hoàn tất thông báo với Bộ Công Thương"
        aria-label="Kiểm tra thông tin website đã thông báo tại Cổng thông tin Quản lý hoạt động TMĐT - Bộ Công Thương"
        className="group inline-flex items-center gap-2 rounded-xl border border-blue-200/90 bg-blue-50/70 px-3 py-1.5 text-xs text-blue-900 hover:bg-blue-100/80 hover:border-blue-300 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white shrink-0">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="text-left leading-tight">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-blue-700">
            Bộ Công Thương
          </span>
          <span className="block text-xs font-bold text-blue-950">
            {bctConfig.badgeType === 'dang-ky' ? 'ĐÃ ĐĂNG KÝ' : 'ĐÃ THÔNG BÁO'}
          </span>
        </div>
      </a>
    </div>
  );
}
