import type {
  AdminAnnouncementDto,
  AnnouncementInput,
  AnnouncementPatch,
  AnnouncementPage,
  AdminAnnouncementQuery,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString, safePathSegment } from './helpers.js';

export interface ContentAdminApi {
  listAnnouncements(input?: AdminAnnouncementQuery): Promise<AnnouncementPage>;
  listDiscountCodes(
    input?: import('@sumistore/contracts').DiscountListQuery,
  ): Promise<import('@sumistore/contracts').DiscountPage>;
  getDiscountCode(id: string): Promise<import('@sumistore/contracts').AdminDiscountCode>;
  createDiscountCode(
    input: import('@sumistore/contracts').DiscountCodeInput,
  ): Promise<import('@sumistore/contracts').AdminDiscountCode>;
  updateDiscountCode(
    id: string,
    input: { revision: number; rules: import('@sumistore/contracts').DiscountCodeInput },
  ): Promise<import('@sumistore/contracts').AdminDiscountCode>;
  patchDiscountCode(
    id: string,
    input: { revision: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
  ): Promise<import('@sumistore/contracts').AdminDiscountCode>;
  getAnnouncement(id: string): Promise<AdminAnnouncementDto>;
  createAnnouncement(input: AnnouncementInput): Promise<AdminAnnouncementDto>;
  updateAnnouncement(id: string, input: AnnouncementPatch): Promise<AdminAnnouncementDto>;
  publishAnnouncement(id: string): Promise<AdminAnnouncementDto>;
  archiveAnnouncement(id: string): Promise<AdminAnnouncementDto>;
}

export function createContentAdminApi(transport: AdminServerTransport): ContentAdminApi {
  const provider: ContentAdminApi = {
    async listAnnouncements(input = {}) {
      return transport.get(`/admin/announcements${queryString(input)}`);
    },
    async listDiscountCodes(input = {}) {
      return transport.get(`/admin/discount-codes${queryString(input)}`);
    },
    async getDiscountCode(id) {
      return transport.get(`/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`);
    },
    async createDiscountCode(input) {
      return transport.request('POST', '/admin/discount-codes', undefined, input);
    },
    async updateDiscountCode(id, input) {
      return transport.request(
        'PUT',
        `/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`,
        undefined,
        input,
      );
    },
    async patchDiscountCode(id, input) {
      return transport.request(
        'PATCH',
        `/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`,
        undefined,
        input,
      );
    },
    async getAnnouncement(id) {
      return transport.get(`/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}`);
    },
    async createAnnouncement(input) {
      return transport.request('POST', '/admin/announcements', undefined, input);
    },
    async updateAnnouncement(id, input) {
      return transport.request(
        'PATCH',
        `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}`,
        undefined,
        input,
      );
    },
    async publishAnnouncement(id) {
      return transport.request(
        'POST',
        `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}/publish`,
        undefined,
        {},
      );
    },
    async archiveAnnouncement(id) {
      return transport.request(
        'POST',
        `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}/archive`,
        undefined,
        {},
      );
    },
  };
  return provider;
}
