/**
 * Cấu hình thông tin pháp lý, chủ thể kinh doanh và trạng thái thông báo Bộ Công Thương của PhoStore.
 *
 * Lưu ý quan trọng theo Luật Thương mại điện tử số 122/2025/QH15 và Nghị định số 248/2026/NĐ-CP ngày 30/6/2026:
 * - Không xuất bản thông tin giả, placeholder hoặc dữ liệu chưa được xác minh lên production.
 * - Các trường chưa có dữ liệu sẽ trả về null và hiển thị thông báo trung thực, minh bạch.
 * - Biểu tượng Bộ Công Thương chỉ được hiển thị khi đã có xác nhận hợp lệ và URL chính thức từ online.gov.vn.
 */

export interface BusinessInfoConfig {
  /** Tên hộ kinh doanh / tổ chức / cá nhân chủ quản nền tảng */
  ownerName: string | null;
  /** Tên người đại diện theo pháp luật / Chủ hộ kinh doanh (Điều 4 NĐ 248/2026/NĐ-CP) */
  representativeName: string | null;
  /** Mã số thuế hộ kinh doanh / mã số thuế cá nhân / mã số doanh nghiệp */
  taxId: string | null;
  /** Số, ngày cấp, nơi cấp Giấy chứng nhận đăng ký hộ kinh doanh / doanh nghiệp (nếu có) */
  businessRegistration: string | null;
  /** Địa chỉ trụ sở kinh doanh hoặc địa chỉ cư trú của chủ quản nền tảng */
  contactAddress: string | null;
  /** Email chính thức tiếp nhận thông báo, phản ánh, khiếu nại và hỗ trợ khách hàng */
  contactEmail: string | null;
  /** Số điện thoại liên hệ chính thức */
  contactPhone: string | null;
  /** Thời gian làm việc / tiếp nhận hỗ trợ */
  operatingHours: string;
}

export interface Decree248PolicyNavItem {
  /** Thứ tự điều luật tại Chương II Nghị định 248/2026/NĐ-CP */
  article: string;
  /** Đường dẫn trang chi tiết */
  href: string;
  /** Tên ngắn hiển thị tại Footer & Sidebar theo đúng tên chính sách tại NĐ 248/2026/NĐ-CP */
  label: string;
  /** Tiêu đề đầy đủ trên Trung tâm Chính sách */
  title: string;
  /** Mô tả tóm tắt */
  description: string;
  /** Nhãn phân nhóm */
  badge: string;
}

/**
 * Danh mục chính sách công khai bắt buộc theo đúng trình tự Chương II (Điều 4 đến Điều 16)
 * Nghị định số 248/2026/NĐ-CP (không bao gồm Điều 12 - Livestream bán hàng vì nền tảng không phát sinh).
 *
 * QUAN TRỌNG: Không đảo lộn thứ tự mảng này để bảo đảm bố cục và trình tự thống nhất
 * giữa màn hình chính (Footer), Trung tâm chính sách (/policies), Sidebar và Hồ sơ Online.gov.vn.
 */
export const DECREE_248_POLICIES: readonly Decree248PolicyNavItem[] = [
  {
    article: 'Điều 4',
    href: '/policies/owner',
    label: 'Thông tin về chủ quản nền tảng',
    title: 'Thông tin về chủ quản nền tảng thương mại điện tử',
    description:
      'Thông tin pháp lý định danh chủ quản nền tảng, địa chỉ trụ sở/cư trú, mã số thuế và đầu mối liên hệ chính thức.',
    badge: 'Điều 4 • Chủ quản',
  },
  {
    article: 'Điều 5',
    href: '/policies/privacy',
    label: 'Chính sách bảo mật',
    title: 'Chính sách bảo mật',
    description:
      'Mục đích và phạm vi thu thập, phạm vi sử dụng, thời gian lưu trữ, đối tượng tiếp cận và biện pháp bảo mật dữ liệu cá nhân.',
    badge: 'Điều 5 • Bảo mật',
  },
  {
    article: 'Điều 6',
    href: '/policies/terms',
    label: 'Quyền và nghĩa vụ của các bên',
    title: 'Quyền và nghĩa vụ của các bên',
    description:
      'Quy định rõ ràng quyền và nghĩa vụ của Chủ quản nền tảng thương mại điện tử (PhoStore) và Người mua khi tham gia giao dịch.',
    badge: 'Điều 6 • Quyền & nghĩa vụ',
  },
  {
    article: 'Điều 7',
    href: '/support/complaints',
    label: 'Tiếp nhận & giải quyết khiếu nại',
    title: 'Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại',
    description:
      'Kênh liên hệ trực tuyến, trình tự tiếp nhận, thời hạn phản hồi/giải quyết và công cụ theo dõi tiến độ khiếu nại.',
    badge: 'Điều 7 • Khiếu nại',
  },
  {
    article: 'Điều 8',
    href: '/policies/pricing',
    label: 'Chính sách về giá',
    title: 'Chính sách về giá',
    description:
      'Niêm yết giá bằng Đồng Việt Nam (VND), minh bạch thuế, chi phí phát sinh (0 ₫), nguyên tắc chốt giá và mã giảm giá.',
    badge: 'Điều 8 • Chính sách giá',
  },
  {
    article: 'Điều 9',
    href: '/policies/conditions',
    label: 'Điều kiện & hạn chế cung cấp',
    title: 'Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ',
    description:
      'Điều kiện giao dịch, giới hạn thời gian cung cấp, phạm vi địa lý áp dụng, giới hạn số lượng và các trường hợp từ chối cung ứng.',
    badge: 'Điều 9 • Điều kiện cung cấp',
  },
  {
    article: 'Điều 10',
    href: '/policies/payment',
    label: 'Chính sách thanh toán',
    title: 'Chính sách thanh toán',
    description:
      'Các phương thức thanh toán được chấp nhận (VietQR qua payOS và Số dư ví trả trước nội bộ) và phương thức hoàn tiền.',
    badge: 'Điều 10 • Thanh toán',
  },
  {
    article: 'Điều 11',
    href: '/policies/display-priority',
    label: 'Chính sách về ưu tiên hiển thị',
    title: 'Chính sách về ưu tiên hiển thị',
    description:
      'Công khai các tiêu chí sắp xếp, lọc tìm kiếm sản phẩm/dịch vụ và hướng dẫn người mua tự tùy chọn tiêu chí hiển thị.',
    badge: 'Điều 11 • Ưu tiên hiển thị',
  },
  {
    article: 'Điều 13',
    href: '/policies/delivery',
    label: 'Chính sách giao hàng',
    title: 'Chính sách giao hàng',
    description:
      'Phương thức bàn giao hàng hóa số trực tuyến, thời hạn ước tính, giới hạn địa lý (nếu có) và chính sách kiểm tra khi nhận.',
    badge: 'Điều 13 • Giao hàng',
  },
  {
    article: 'Điều 14',
    href: '/policies/refund',
    label: 'Chính sách đổi trả & hoàn tiền',
    title: 'Chính sách về đổi trả hàng và hoàn tiền',
    description:
      'Điều kiện hàng hóa được đổi trả/hoàn tiền, thời hạn yêu cầu, quy trình xử lý, phương thức thực hiện và chi phí hoàn trả.',
    badge: 'Điều 14 • Đổi trả & hoàn tiền',
  },
  {
    article: 'Điều 15',
    href: '/policies/service-delivery',
    label: 'Phương thức cung cấp dịch vụ',
    title: 'Chính sách về phương thức cung cấp dịch vụ',
    description:
      'Thời hạn sử dụng, loại thiết bị phù hợp, số lượng thiết bị đồng thời, cách sử dụng, tính năng chính và các hạn chế dịch vụ.',
    badge: 'Điều 15 • Cung cấp dịch vụ',
  },
  {
    article: 'Điều 16',
    href: '/policies/service-termination',
    label: 'Chấm dứt dịch vụ & hoàn tiền',
    title: 'Chính sách chấm dứt dịch vụ và hoàn tiền',
    description:
      'Các trường hợp chấm dứt dịch vụ, thời điểm chấm dứt hiệu lực, quy trình phản hồi thông báo và cách thức hoàn tiền.',
    badge: 'Điều 16 • Chấm dứt dịch vụ',
  },
] as const;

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
  platformDomain: string;
  tagline: string;
  shortDescription: string;
  telegramSupportUsername: string;
  telegramSupportUrl: string;
  facebookUrl: string | null;
  zaloUrl: string | null;
  businessInfo: BusinessInfoConfig;
  bctVerification: BctVerificationConfig;
}

export interface SupportSocialLinks {
  telegramUrl: string;
  facebookUrl: string | null;
  zaloUrl: string | null;
}

function cleanEnvString(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function cleanExternalHttpUrl(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function getSupportSocialLinks(overrides?: {
  telegramUrl?: string | null;
  facebookUrl?: string | null;
  zaloUrl?: string | null;
}): SupportSocialLinks {
  const envTelegramUrl = cleanExternalHttpUrl(process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL);
  const envFacebookUrl = cleanExternalHttpUrl(process.env.NEXT_PUBLIC_FACEBOOK_URL);
  const envZaloUrl = cleanExternalHttpUrl(process.env.NEXT_PUBLIC_ZALO_URL);

  return {
    telegramUrl:
      cleanExternalHttpUrl(overrides?.telegramUrl) ?? envTelegramUrl ?? 'https://t.me/phohoccode',
    facebookUrl:
      overrides?.facebookUrl !== undefined
        ? cleanExternalHttpUrl(overrides.facebookUrl)
        : envFacebookUrl,
    zaloUrl:
      overrides?.zaloUrl !== undefined ? cleanExternalHttpUrl(overrides.zaloUrl) : envZaloUrl,
  };
}

export function getSiteLegalConfig(): SiteLegalConfig {
  const isBctVerifiedEnv = process.env.NEXT_PUBLIC_BCT_VERIFIED === 'true';
  const bctUrlEnv = cleanEnvString(process.env.NEXT_PUBLIC_BCT_URL);
  const brandNameEnv = cleanEnvString(process.env.NEXT_PUBLIC_STORE_DISPLAY_NAME);
  const platformDomainEnv = cleanEnvString(process.env.NEXT_PUBLIC_SITE_DOMAIN);
  const socialLinks = getSupportSocialLinks();

  return {
    brandName: brandNameEnv ?? 'PhoStore',
    platformDomain: platformDomainEnv ?? 'phostore.shop',
    tagline: 'Digital Goods & Developer Tools',
    shortDescription:
      'Nền tảng thương mại điện tử kinh doanh trực tiếp phân phối sản phẩm số, công cụ lập trình và dịch vụ bản quyền chính hãng dành cho cộng đồng công nghệ.',
    telegramSupportUsername: '@phohoccode',
    telegramSupportUrl: socialLinks.telegramUrl,
    facebookUrl: socialLinks.facebookUrl,
    zaloUrl: socialLinks.zaloUrl,
    businessInfo: {
      ownerName: cleanEnvString(process.env.NEXT_PUBLIC_SITE_OWNER_NAME),
      representativeName: cleanEnvString(process.env.NEXT_PUBLIC_SITE_REPRESENTATIVE),
      taxId: cleanEnvString(process.env.NEXT_PUBLIC_SITE_TAX_ID),
      businessRegistration: cleanEnvString(process.env.NEXT_PUBLIC_SITE_BUSINESS_REG),
      contactAddress: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_ADDRESS),
      contactEmail: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_EMAIL),
      contactPhone: cleanEnvString(process.env.NEXT_PUBLIC_SITE_CONTACT_PHONE),
      operatingHours:
        'Đặt hàng & bàn giao tự động 24/7 • Hỗ trợ trực tiếp 08:00–22:00 hàng ngày',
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
