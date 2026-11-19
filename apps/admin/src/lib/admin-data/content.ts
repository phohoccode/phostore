import type { AdminAnnouncementQuery } from '@sumistore/contracts';
import type {
  AdminAnnouncementDto,
  AnnouncementInput,
  AnnouncementPatch,
  AnnouncementPage,
  DiscountCodeInput,
  AdminDiscountCode,
  DiscountListQuery,
  DiscountPage,
} from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface ContentDataProvider {
  getAnnouncements(
    query?: Omit<AdminAnnouncementQuery, 'status' | 'kind' | 'placement'> & {
      status?: string;
      kind?: string;
      placement?: string;
    },
    options?: RequestOptions,
  ): Promise<AnnouncementPage>;
  getAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;
  createAnnouncement(
    input: AnnouncementInput,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto>;
  updateAnnouncement(
    id: string,
    patch: AnnouncementPatch,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto>;
  publishAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;
  archiveAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;
  getDiscountCodes(query?: DiscountListQuery, options?: RequestOptions): Promise<DiscountPage>;
  getDiscountCode(id: string, options?: RequestOptions): Promise<AdminDiscountCode>;
  createDiscountCode(
    input: DiscountCodeInput,
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
  updateDiscountCode(
    id: string,
    input: { revision: number; rules: DiscountCodeInput },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
  patchDiscountCode(
    id: string,
    input: { revision: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
}

export function createContentDataProvider(client: AdminQueryClient): ContentDataProvider {
  const provider: ContentDataProvider = {
    async getAnnouncements(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.status) sp.set('status', query.status);
      if (query?.kind) sp.set('kind', query.kind);
      if (query?.placement) sp.set('placement', query.placement);
      if (query?.search) sp.set('search', query.search);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<AnnouncementPage>(`announcements${q}`, {
        signal: options?.signal,
      });
    },
    async getAnnouncement(id, options) {
      return client.request<AdminAnnouncementDto>(`announcements/${encodeURIComponent(id)}`, {
        signal: options?.signal,
      });
    },
    async createAnnouncement(input, options) {
      return client.request<AdminAnnouncementDto>('announcements', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
    async updateAnnouncement(id, patch, options) {
      return client.request<AdminAnnouncementDto>(`announcements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
        signal: options?.signal,
      });
    },
    async publishAnnouncement(id, options) {
      return client.request<AdminAnnouncementDto>(
        `announcements/${encodeURIComponent(id)}/publish`,
        {
          method: 'POST',
          body: JSON.stringify({}),
          signal: options?.signal,
        },
      );
    },
    async archiveAnnouncement(id, options) {
      return client.request<AdminAnnouncementDto>(
        `announcements/${encodeURIComponent(id)}/archive`,
        {
          method: 'POST',
          body: JSON.stringify({}),
          signal: options?.signal,
        },
      );
    },
    async getDiscountCodes(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.visibility) sp.set('visibility', query.visibility);
      if (query?.active) sp.set('active', query.active);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<DiscountPage>(`discount-codes${q}`, {
        signal: options?.signal,
      });
    },
    async getDiscountCode(id, options) {
      return client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
        signal: options?.signal,
      });
    },
    async createDiscountCode(input, options) {
      return client.request<AdminDiscountCode>('discount-codes', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
    async updateDiscountCode(id, input, options) {
      return client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
    async patchDiscountCode(id, input, options) {
      return client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
  };
  return provider;
}
