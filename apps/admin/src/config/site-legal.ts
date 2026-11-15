/**
 * Cấu hình thông tin pháp lý, chủ thể kinh doanh và trạng thái thông báo Bộ Công Thương của PhoStore.
 *
 * Lưu ý quan trọng theo quy định pháp luật thương mại điện tử Việt Nam (Nghị định 52/2013/NĐ-CP và Nghị định 85/2021/NĐ-CP):
 * - Không xuất bản thông tin giả, placeholder hoặc dữ liệu chưa được xác minh lên production.
 * - Các trường chưa có dữ liệu sẽ trả về null và hiển thị thông báo trung thực, minh bạch.
 * - Biểu tượng Bộ Công Thương chỉ được hiển thị khi đã có xác nhận hợp lệ và URL chính thức từ online.gov.vn.
 */

export interface BusinessInfoConfig {
  /** Tên chủ sở hữu hoặc doanh nghiệp/hộ kinh doanh */
  ownerName: string | null;
  /** Mã số thuế hoặc mã số doanh nghiệp (nếu áp dụng) */
  taxId: string | null;
  /** Địa chỉ trụ sở hoặc địa chỉ liên hệ chính thức */
  contactAddress: string | null;
  /** Email chính thức tiếp nhận thông báo và hỗ trợ khách hàng */
  contactEmail: string | null;
  /** Số điện thoại liên hệ chính thức */
  contactPhone: string | null;
  /** Thời gian làm việc / tiếp nhận hỗ trợ */
  operatingHours: string;
}

export interface BctVerificationConfig {
  /** Trạng thái đã hoàn tất thủ tục thông báo với Bộ Công Thương (mặc định luôn là false nếu chưa có xác nhận) */
  isRegistered: boolean;
  /** Đường dẫn kiểm tra xác thực chính thức trên Cổng thông tin Quản lý hoạt động TMĐT (online.gov.vn) */
  verificationUrl: string | null;
  /** Loại hình thông báo theo quy định (thông báo website TMĐT bán hàng) */
  badgeType: 'thong-bao' | 'dang-ky';
}

export interface SiteLegalConfig {
  brandName: string;
  tagline: string;
  shortDescription: string;
  telegramSupportUsername: string;
  telegramSupportUrl: string;
  businessInfo: BusinessInfoConfig;
  bctVerification: BctVerificationConfig;
}

function cleanEnvString(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getSiteLegalConfig(): SiteLegalConfig {
  const isBctVerifiedEnv = process.env.NEXT_PUBLIC_BCT_VERIFIED === 'true';
  const bctUrlEnv = cleanEnvString(process.env.NEXT_PUBLIC_BCT_URL);

  return {
    brandName: 'PhoStore',
    tagline: 'Digital Goods & Developer Tools',
    shortDescription:
      'Nền tảng phân phối tài nguyên bản quyền số, công cụ lập trình và tài khoản dịch vụ chính hãng dành riêng cho Developer và cộng đồng công nghệ.',
    telegramSupportUsername: '@phohoccode',
    telegramSupportUrl: 'https://t.me/phohoccode',
    businessInfo: {
      ownerName: cleanEnvString(process.env.NEXT_PUBLIC_SITE_OWNER_NAME),
      taxId: cleanEnvString(process.env.NEXT_PUBLIC_SITE_TAX_ID),
      contactAddress: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_ADDRESS),
      contactEmail: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_EMAIL),
      contactPhone: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_PHONE),
      operatingHours: 'Hỗ trợ trực tuyến 24/7 (Đơn hàng & Giao sản phẩm số tự động)',
    },
    bctVerification: {
      isRegistered: isBctVerifiedEnv,
      verificationUrl: bctUrlEnv,
      badgeType: 'thong-bao',
    },
  };
}

/**
 * Kiểm tra xem trạng thái Bộ Công Thương có hợp lệ để hiển thị huy hiệu hay không.
 * Điều kiện:
 * 1. isRegistered === true
 * 2. verificationUrl là URL hợp lệ có giao thức http/https và thuộc tên miền chính thức online.gov.vn
 */
export function isBctVerified(config: BctVerificationConfig): boolean {
  if (!config || !config.isRegistered) return false;
  if (!config.verificationUrl || typeof config.verificationUrl !== 'string') return false;

  try {
    const parsed = new URL(config.verificationUrl);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const isMoitDomain =
      parsed.hostname === 'online.gov.vn' || parsed.hostname.endsWith('.online.gov.vn');
    return isHttp && isMoitDomain;
  } catch {
    return false;
  }
}
